<#
  freeze.ps1 (content kit): freezes Mr. Flauto's keyed workbook for one job, and finds what changed since another.

    powershell -NoProfile -ExecutionPolicy Bypass -File freeze.ps1 -Xlsx "<his workbook>.xlsx" -Out "<job folder>\xls"
    ... -Previous "<an earlier job>\xls\workbook-2026-12-17-1345.tsv"     also the diff

  Reads the Questions sheet ONLY (never another sheet) and writes it, one line a row, tabs and newlines flattened,
  the sheet row number first and the header line first, to <Out>\workbook-<saved yyyy-MM-dd-HHmm>.tsv (the time
  the file was last saved), with <Out>\workbook-<...>.txt (the file's path, size, saved time, and SHA-1). The job
  works only from that copy: a save he makes mid-job waits for the next job. A copy of the same save is not
  written twice.
  With -Previous: matches every row to the earlier copy by its question text (stem, choices in any order, key;
  presort-core.cs Sig), not its row number, and writes <Out>\diff-<new>-vs-<old>.tsv: row, oldRow, status:
    same       the same question (possibly renumbered: oldRow gives its earlier number)
    changed    the same stem with other choices or another key: decide it again
    new        a question the earlier copy does not have
    removed    (row empty) a question of the earlier copy that this one no longer has
  The ledger (ledger.ps1) keys decisions by the same text, so a later job sends writers only new and changed rows.
#>
param(
  [Parameter(Mandatory)][string]$Xlsx,
  [Parameter(Mandatory)][string]$Out,
  [string]$Previous = "",
  [string]$Sheet = "Questions"
)
$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding($false)
Add-Type -Path (Join-Path $PSScriptRoot "presort-core.cs")
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
New-Item -ItemType Directory -Force $Out | Out-Null
$fi = Get-Item -LiteralPath $Xlsx
$stamp = $fi.LastWriteTime.ToString("yyyy-MM-dd-HHmm")
$tsv = "$Out\workbook-$stamp.tsv"

if (Test-Path $tsv) { "already frozen: $tsv" }
else {
  # Open shared, so a workbook open in Excel can still be read.
  $fs = [IO.File]::Open($fi.FullName, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  try {
    $sha = (New-Object Security.Cryptography.SHA1Managed).ComputeHash($fs); $fs.Position = 0
    $zip = New-Object IO.Compression.ZipArchive($fs, [IO.Compression.ZipArchiveMode]::Read)
    function Read-Entry($name) { $e = $zip.GetEntry($name); if (-not $e) { return $null }; $r = New-Object IO.StreamReader($e.Open()); $t = $r.ReadToEnd(); $r.Close(); [xml]$t }
    $wb = Read-Entry "xl/workbook.xml"; $rels = Read-Entry "xl/_rels/workbook.xml.rels"
    $sh = @($wb.workbook.sheets.sheet) | Where-Object { $_.name -eq $Sheet }
    if (-not $sh) { throw "the workbook has no sheet named $Sheet" }
    $rid = $sh.GetAttribute("id", "http://schemas.openxmlformats.org/officeDocument/2006/relationships")
    $target = (@($rels.Relationships.Relationship) | Where-Object { $_.Id -eq $rid }).Target
    $x = Read-Entry ("xl/" + ($target -replace "^/?xl/", ""))
    $ss = New-Object System.Collections.Generic.List[string]
    $sx = Read-Entry "xl/sharedStrings.xml"; if ($sx) { foreach ($si in $sx.sst.si) { $ss.Add($si.InnerText) } }
    function ColIdx($ref) { $n = 0; foreach ($ch in ($ref -replace "\d", "").ToCharArray()) { $n = $n * 26 + ([int]$ch - 64) }; $n - 1 }
    $lines = New-Object System.Collections.Generic.List[string]
    foreach ($row in $x.worksheet.sheetData.row) {
      $vals = @{}; $max = 0
      foreach ($c in $row.c) {
        $i = ColIdx $c.r; if ($i -gt $max) { $max = $i }
        $v = if ($c.t -eq "s") { $ss[[int]$c.v] } elseif ($c.t -eq "inlineStr") { $c.is.InnerText } else { $c.v }
        $vals[$i] = ("$v" -replace "\r?\n", " \n " -replace "`t", " ")
      }
      $cells = @(); for ($i = 0; $i -le [Math]::Max($max, 9); $i++) { $cells += $(if ($vals.ContainsKey($i)) { $vals[$i] } else { "" }) }
      $lines.Add(("{0}`t" -f $row.r) + ($cells -join "`t"))
    }
    $zip.Dispose()
  } finally { $fs.Dispose() }
  [IO.File]::WriteAllLines($tsv, $lines, $utf8)
  [IO.File]::WriteAllLines("$Out\workbook-$stamp.txt", [string[]]@("file`t$($fi.FullName)", "bytes`t$($fi.Length)", "saved`t$($fi.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))", "sha1`t$((($sha | ForEach-Object { $_.ToString('x2') }) -join ''))", "sheet`t$Sheet", "rows`t$($lines.Count - 1)"), $utf8)
  "frozen: $tsv ($($lines.Count - 1) rows, sheet $Sheet, saved $($fi.LastWriteTime.ToString('yyyy-MM-dd HH:mm')))"
}

if (-not $Previous) { return }
function Read-Rows([string]$path) {
  $ls = [IO.File]::ReadAllLines($path, $utf8); $hdr = $ls[0] -split "`t"
  function C([string]$p) { for ($i = 0; $i -lt $hdr.Count; $i++) { if ($hdr[$i] -match $p) { return $i } }; return -1 }
  $cQ = C '^Question$'; $cK = C '^Correct$'; $cC = @(); foreach ($L in "ABCDEFGHI".ToCharArray()) { $cC += (C "^Choice $L$") }
  if ($cQ -lt 0 -or $cK -lt 0) { throw "$path has no Question or Correct column" }
  $out = New-Object System.Collections.ArrayList
  foreach ($ln in ($ls | Select-Object -Skip 1)) { $c = $ln -split "`t"; if (-not $c[$cQ]) { continue }
    $ch = @(); $letters = @(); for ($i = 0; $i -lt 9; $i++) { $ci = $cC[$i]; if ($ci -ge 0 -and $ci -lt $c.Count -and $c[$ci]) { $ch += $c[$ci]; $letters += "ABCDEFGHI"[$i] } }
    $keys = @(); foreach ($k in ($c[$cK] -replace "[^A-I]", "").ToCharArray()) { $ix = [array]::IndexOf($letters, $k); if ($ix -ge 0) { $keys += $ch[$ix] } }
    $it = New-Object PsItem; $it.Stem = $c[$cQ]; $it.Choices = [string[]]$ch; $it.Keys = [string[]]$keys; [PsCore]::Prepare($it)
    [void]$out.Add([pscustomobject]@{ row = $c[0]; sig = [PsCore]::Sig($it); stem = [PsCore]::Norm($c[$cQ]) }) }
  return ,$out
}
$new = Read-Rows $tsv; $old = Read-Rows $Previous
$oldSig = @{}; $oldStem = @{}; foreach ($r in $old) { if (-not $oldSig.ContainsKey($r.sig)) { $oldSig[$r.sig] = $r.row }; if (-not $oldStem.ContainsKey($r.stem)) { $oldStem[$r.stem] = $r.row } }
$seen = @{}; $d = New-Object System.Collections.Generic.List[string]; $d.Add("row`toldRow`tstatus"); $n = @{ same = 0; changed = 0; new = 0; removed = 0 }; $moved = 0
foreach ($r in $new) {
  if ($oldSig.ContainsKey($r.sig)) { $d.Add("$($r.row)`t$($oldSig[$r.sig])`tsame"); $n.same++; $seen[$r.sig] = 1; if ($oldSig[$r.sig] -ne $r.row) { $moved++ } }
  elseif ($oldStem.ContainsKey($r.stem)) { $d.Add("$($r.row)`t$($oldStem[$r.stem])`tchanged"); $n.changed++ }
  else { $d.Add("$($r.row)`t`tnew"); $n.new++ }
}
$newStem = @{}; foreach ($r in $new) { $newStem[$r.stem] = 1 }
foreach ($r in $old) { if (-not $seen.ContainsKey($r.sig) -and -not $newStem.ContainsKey($r.stem)) { $d.Add("`t$($r.row)`tremoved"); $n.removed++ } }
$dn = "$Out\diff-" + [IO.Path]::GetFileNameWithoutExtension($tsv) + "-vs-" + [IO.Path]::GetFileNameWithoutExtension($Previous) + ".tsv"
[IO.File]::WriteAllLines($dn, $d, $utf8)
"diff against $(Split-Path $Previous -Leaf): same $($n.same) ($moved renumbered), changed $($n.changed), new $($n.new), removed $($n.removed) -> $dn"

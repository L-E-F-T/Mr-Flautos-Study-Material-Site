# presort.ps1: sorts one unit's keyed XLS rows before the writers see them (content kit).
# 1. Folds rows that are the same question (same key, near-identical stem and choices) so a writer sees one.
# 2. Ranks the published questions nearest each row (stem and key similarity, a same-key flag).
# 3. Clears a row as asked only on the evidence the back-test proved certain (tier 1).
# 4. Writes a dossier for every other row: its nearest questions, the bullets it matches, and the reading
#    passages that hold its key words, so the writer need not search the reading or the pack.
# Writes only under -Out (default <Scratch>\presort-<unit>). Reads the published packs from data\ or a git ref.
param(
  [string]$Exam = "",
  [Parameter(Mandatory)][string]$Unit,
  [Parameter(Mandatory)][string]$Rows,
  [Parameter(Mandatory)][string]$Scratch,
  [string]$RowList = "",
  [string]$Text = "",
  [string]$Ref = "",
  [string]$Out = "",
  [string]$Repo = "C:\CompTIA Website",
  [int]$Near = 5,
  [string]$Ledger = ""
)
$ErrorActionPreference = "Stop"
if (@("a-plus-core-1", "a-plus-core-2", "network-plus", "security-plus") -notcontains $Exam) { throw "-Exam must be a-plus-core-1, a-plus-core-2, network-plus, or security-plus" }
$enc = New-Object Text.UTF8Encoding $false
if (-not $Text) { $Text = Join-Path $Scratch "text" }
if (-not $Out) { $Out = Join-Path $Scratch "presort-$Unit" }
New-Item -ItemType Directory -Force $Out | Out-Null
Add-Type -Path (Join-Path $PSScriptRoot "presort-core.cs")
$unitNum = ($Unit -replace '\.0$', '')

# ---- published questions (data\ or a git ref) ----
[Console]::OutputEncoding = [Text.Encoding]::UTF8
function Read-RepoFile([string]$rel) {
  if ($Ref) { $t = (& git -C $Repo show "${Ref}:$rel") -join "`n"; if ($LASTEXITCODE) { throw "git show ${Ref}:$rel failed" }; return $t }
  return [IO.File]::ReadAllText((Join-Path $Repo $rel), $enc)
}
$qdir = "data/$Exam/questions"
$man = (Read-RepoFile "$qdir/manifest.json") | ConvertFrom-Json
$qs = New-Object 'System.Collections.Generic.List[PsItem]'
$qinfo = @{}
foreach ($p in $man.packs) {
  $pk = (Read-RepoFile "$qdir/$p") | ConvertFrom-Json
  foreach ($q in $pk.questions) {
    $it = New-Object PsItem
    $it.Id = $q.id; $it.Stem = $q.stem
    $it.Choices = [string[]]@($q.choices | ForEach-Object { $_.text })
    $it.Keys = [string[]]@(@($q.answer) | ForEach-Object { $a = $_; ($q.choices | Where-Object { $_.id -eq $a }).text })
    $it.Obj = "$(@($q.objectives)[0])"; $it.InUnit = ("$($q.reference.section)" -like "$unitNum.*")
    [PsCore]::Prepare($it); $qs.Add($it)
    $qinfo[$q.id] = [pscustomobject]@{ section = $q.reference.section; objectives = ($q.objectives -join ","); basedOn = $q.origin.basedOn; stem = $q.stem; key = ($it.Keys -join " | ") }
  }
}
$basedOn = @{}; foreach ($k in $qinfo.Keys) { if ($qinfo[$k].basedOn) { $basedOn[$qinfo[$k].basedOn] = $k } }
$qhash = @{}; foreach ($q in $qs) { $qhash[$q.Id] = [PsCore]::Hash([PsCore]::Norm($q.Stem) + "#" + ((@($q.Keys | ForEach-Object { [PsCore]::Norm($_) }) | Sort-Object) -join "|")) }

# ---- units.json and objectives.json ----
$units = [IO.File]::ReadAllText("$Repo\data\$Exam\units.json", $enc) | ConvertFrom-Json
$u = $units.units | Where-Object { $_.id -eq $Unit }
if (-not $u) { throw "unit $Unit is not in units.json" }
$lessonObj = [ordered]@{}; $sections = @(); $secLesson = @{}
foreach ($l in $u.subunits) { $lessonObj[$l.id] = @($l.objectives); foreach ($s in $l.sections) { $sections += $s.id; $secLesson[$s.id] = $l.id } }
$objs = [IO.File]::ReadAllText("$Repo\data\$Exam\objectives.json", $enc) | ConvertFrom-Json
$objTitle = @{}; $bullets = New-Object System.Collections.ArrayList
foreach ($d in $objs.domains) { foreach ($o in $d.objectives) {
  $objTitle[$o.id] = $o.title
  foreach ($b in $o.subobjectives) {
    [void]$bullets.Add([pscustomobject]@{ obj = $o.id; id = $b.id; line = $b.title; tok = [PsCore]::Tokens($b.title) })
    foreach ($dl in @($b.details)) { if ($dl) { [void]$bullets.Add([pscustomobject]@{ obj = $o.id; id = $b.id; line = "$($b.title) > $dl"; tok = [PsCore]::Tokens($dl) }) } }
  } } }

# ---- rows of his XLS (rows.tsv: a header line, the sheet row number first) ----
$lines = [IO.File]::ReadAllLines($Rows, $enc)
$hdr = $lines[0] -split "`t"
function Col([string]$pat) { for ($i = 0; $i -lt $hdr.Count; $i++) { if ($hdr[$i] -match $pat) { return $i } }; return -1 }
$cQ = Col '^Question$'; $cKey = Col '^Correct$'; $cKeyText = Col '^Correct answer$'; $cExp = Col '^Explanation$'
$cObj = Col '^Objective'; $cType = Col '^Type$'; $cLesson = Col '^Lesson$'; $cUnit = Col '^Unit$'
$cCh = @(); foreach ($L in "ABCDEFGHI".ToCharArray()) { $cCh += (Col "^Choice $L$") }
if ($cQ -lt 0 -or $cKey -lt 0 -or $cCh[0] -lt 0) { throw "rows file has no Question, Correct, or Choice A column" }
$want = $null; $listInfo = @{}
if ($RowList) {
  $want = New-Object System.Collections.ArrayList
  foreach ($r in (Import-Csv $RowList -Delimiter "`t")) { [void]$want.Add($r.row); $listInfo[$r.row] = $r }
}
$byRow = @{}
foreach ($ln in ($lines | Select-Object -Skip 1)) { $c = $ln -split "`t"; $byRow[$c[0]] = $c }
if (-not $want) { $want = @($byRow.Keys | Where-Object { $cUnit -ge 0 -and $byRow[$_][$cUnit] -eq $Unit } | Sort-Object { [int]$_ }) }
if (-not @($want).Count) { throw "no rows for unit $Unit (give -RowList, or rows whose Unit column is $Unit)" }

$rowsL = New-Object System.Collections.ArrayList
$items = New-Object 'System.Collections.Generic.List[PsItem]'
foreach ($r in $want) {
  $c = $byRow[$r]; if (-not $c) { throw "row $r is not in $Rows" }
  $ch = @(); $letters = @()
  for ($i = 0; $i -lt 9; $i++) { $ci = $cCh[$i]; if ($ci -ge 0 -and $ci -lt $c.Count -and $c[$ci]) { $ch += $c[$ci]; $letters += "ABCDEFGHI"[$i] } }
  $kl = ($c[$cKey] -replace "[^A-I]", "").ToCharArray()
  $keys = @(); foreach ($k in $kl) { $ix = [array]::IndexOf($letters, $k); if ($ix -ge 0) { $keys += $ch[$ix] } }
  if (-not $keys.Count -and $cKeyText -ge 0) { $keys = @($c[$cKeyText]) }
  $li = $listInfo[$r]
  $itm = if ($li -and $li.items) { $li.items } else { "XLS row $r" }
  $lesson = if ($li -and $li.lesson) { $li.lesson } elseif ($cLesson -ge 0) { $c[$cLesson] } else { "" }
  $obj = if ($cObj -ge 0) { $c[$cObj] } else { "" }
  $it = New-Object PsItem; $it.Id = "$r"; $it.Stem = $c[$cQ]; $it.Choices = [string[]]$ch; $it.Keys = [string[]]$keys
  $it.Obj = ($obj -replace '[^0-9.]', ''); [PsCore]::Prepare($it); $items.Add($it)
  $type = if ($cType -ge 0) { $c[$cType] } else { "" }
  $fmt = @()
  if ($type -match 'Drag|Match|Order') { $fmt += "a $type row" }
  if ($kl.Count -gt 3) { $fmt += "$($kl.Count) keys (the site asks at most three)" }
  if ($c[$cQ] -match '(?i)as shown|shown below|(following|the|this) (diagram|figure|image|exhibit|graphic|topology)|refer to the') { $fmt += "may need a figure" }
  [void]$rowsL.Add([pscustomobject]@{ row = "$r"; items = $itm; lesson = $lesson; obj = $obj; type = $type; keyL = $c[$cKey]; fmt = $fmt
    stem = $c[$cQ]; ch = $ch; letters = $letters; keys = $keys; exp = $(if ($cExp -ge 0) { $c[$cExp] } else { "" }); it = $it })
}
# ---- 0. the disposition ledger: rows a writer has already decided for this unit (ledger.ps1) ----
# A decision stands while it still holds: asked, while its question is unchanged (refHash); new, once a question
# is based on the row's item; skip, same-row, other-unit, not-settled, and no-reading as they were.
$fromLedger = New-Object System.Collections.Generic.List[string]
if ($Ledger) {
  $led = @{}
  foreach ($l in ([IO.File]::ReadAllLines($Ledger, $enc) | Select-Object -Skip 1)) { $c = $l -split "`t"; if ($c[1] -eq $Unit) { $led[$c[0]] = $c } }
  $keepR = New-Object System.Collections.ArrayList; $keepI = New-Object 'System.Collections.Generic.List[PsItem]'
  $reopened = 0
  for ($i = 0; $i -lt $rowsL.Count; $i++) {
    $x = $rowsL[$i]; $e = $led[[PsCore]::Sig($x.it)]; $ok = $false
    if ($e) {
      $d = $e[2]; $rid = ($e[3] -split '[ ,;]')[0]
      if ($d -eq 'asked') { $ok = (-not $e[4]) -or ($qhash.ContainsKey($rid) -and $qhash[$rid] -eq $e[4]) }
      elseif ($d -eq 'new') { foreach ($s in (@($e[6] -split ',') + @($x.items -split ','))) { if ($basedOn[$s.Trim()]) { $ok = $true; $rid = $basedOn[$s.Trim()] } } }
      else { $ok = $true }
      if (-not $ok) { $reopened++ }
    }
    if ($ok) { $fromLedger.Add("$($x.row)`t$($x.items)`t$($e[2])`t$(if ($e[2] -eq 'new') { $rid } else { $e[3] })`tledger ($($e[7]), $($e[8]), row $($e[5]))") }
    else { [void]$keepR.Add($x); $keepI.Add($x.it) }
  }
  "ledger: $($fromLedger.Count) rows already decided, $reopened reopened (question changed or never published), $($keepR.Count) left"
  $rowsAll = $rowsL.Count; $rowsL = $keepR; $items = $keepI
} else { $rowsAll = $rowsL.Count }
$all = New-Object 'System.Collections.Generic.List[PsItem]'
foreach ($q in $qs) { $all.Add($q) }; foreach ($x in $items) { $all.Add($x) }
[PsCore]::BuildIdf($all)

# ---- 1. fold rows that are the same question ----
$parent = [PsCore]::Fold($items, 0.8, 0.9, 0.65)
$leads = New-Object System.Collections.ArrayList
for ($i = 0; $i -lt $rowsL.Count; $i++) { $rowsL[$i] | Add-Member -NotePropertyName also -NotePropertyValue (New-Object System.Collections.ArrayList) }
for ($i = 0; $i -lt $rowsL.Count; $i++) { if ($parent[$i] -eq $i) { [void]$leads.Add($rowsL[$i]) } else { [void]$rowsL[$parent[$i]].also.Add($rowsL[$i]) } }
$gout = New-Object System.Collections.Generic.List[string]; $gout.Add("row`titems`tsameAs")
foreach ($x in $rowsL) { if ($x.also.Count) { foreach ($y in $x.also) { $gout.Add("$($y.row)`t$($y.items)`t$($x.row)") } } }
[IO.File]::WriteAllLines("$Out\folded.tsv", $gout, $enc)

# ---- 2. nearest published questions ----
$nout = New-Object System.Collections.Generic.List[string]
$nout.Add("row`trank`tqid`tsection`tscore`tall`tstem`tkey`tchoices`tsameKey")
foreach ($x in $leads) {
  $m = [PsCore]::Nearest($x.it, $qs, [Math]::Max($Near, 8))
  $x | Add-Member -NotePropertyName near -NotePropertyValue $m
  $k = 0
  foreach ($mm in $m) { $k++; $q = $qs[$mm.Q]
    $nout.Add(("{0}`t{1}`t{2}`t{3}`t{4:N3}`t{5:N3}`t{6:N3}`t{7:N3}`t{8:N3}`t{9}" -f $x.row, $k, $q.Id, $qinfo[$q.Id].section, $mm.Rank, $mm.All, $mm.Stem, $mm.Key, $mm.Choice, $(if ($mm.SameKey) { 'yes' } else { 'no' }))) }
}
[IO.File]::WriteAllLines("$Out\near.tsv", $nout, $enc)

# ---- 3. clearing: tiers set by the back-test on the Network+ Top off (kit README, "Pre-sort") ----
# used:   one of the row's source items is already the basedOn of a published question.
# tier 1: a question citing the unit has the same key (key cosine 0.8 or more) and a close stem (0.2 or more).
#         Back-test: 33 rows, all asked or same-row, none new.
# A wider tier (same key, any stem) cleared 121 rows in the back-test, 5 of them new: not used.
function Get-Clear($x) {
  foreach ($s in ($x.items -split ",")) { if ($basedOn[$s.Trim()]) { return @("used", $basedOn[$s.Trim()], "asked") } }
  foreach ($mm in $x.near) { $q = $qs[$mm.Q]; if ($q.InUnit -and $mm.Key -ge 0.8 -and $mm.Stem -ge 0.2) { return @("tier 1", $q.Id, "asked") } }
  return $null
}
$cout = New-Object System.Collections.Generic.List[string]; $cout.Add("row`titems`tdisposition`tref`ttier")
$cout.AddRange($fromLedger)
$toWriter = New-Object System.Collections.ArrayList
foreach ($x in $leads) {
  $cl = Get-Clear $x
  $x | Add-Member -NotePropertyName clear -NotePropertyValue $cl
  $clears = [bool]$cl
  if ($clears) { foreach ($y in (@($x) + @($x.also))) { $cout.Add("$($y.row)`t$($y.items)`t$($cl[2])`t$($cl[1])`t$($cl[0])") } }
  else { [void]$toWriter.Add($x) }
}
[IO.File]::WriteAllLines("$Out\cleared.tsv", $cout, $enc)

# ---- 4. dossiers ----
$passages = New-Object System.Collections.ArrayList
foreach ($f in (Get-ChildItem $Text -Filter "*.txt" | Where-Object { $_.Name -match '^\d+\.\d+\.\d+\.txt$' })) {
  $sec = $f.BaseName
  $inUnit = $sections -contains $sec
  $buf = New-Object System.Collections.Generic.List[string]
  $paras = New-Object System.Collections.Generic.List[string]
  foreach ($ln in [IO.File]::ReadAllLines($f.FullName, $enc)) {
    $t = $ln.Trim()
    if ($t -match '^\d+/\d+/\d+, \d+:\d+ [AP]M' -or $t -match 'CertMaster Learn' -or $t -match '^https?://' -or $t -match '^<<<PAGE BREAK>>>') { continue }
    if (-not $t) { if ($buf.Count) { $paras.Add(($buf -join " ")); $buf.Clear() }; continue }
    $buf.Add(($t -replace '\s{2,}', '  '))
  }
  if ($buf.Count) { $paras.Add(($buf -join " ")) }
  $chunk = ""
  foreach ($p in $paras) {
    if ($chunk -and ($chunk.Length + $p.Length) -gt 600) { [void]$passages.Add([pscustomobject]@{ sec = $sec; inUnit = $inUnit; text = $chunk; tok = [PsCore]::Tokens($chunk) }); $chunk = "" }
    $chunk = $(if ($chunk) { "$chunk / $p" } else { $p })
  }
  if ($chunk) { [void]$passages.Add([pscustomobject]@{ sec = $sec; inUnit = $inUnit; text = $chunk; tok = [PsCore]::Tokens($chunk) }) }
}
$unitPass = @($passages | Where-Object { $_.inUnit }); $otherPass = @($passages | Where-Object { -not $_.inUnit })
if (-not $unitPass.Count) { Write-Warning "no reading text for unit $Unit under $Text" }
function Cut([string]$s, [int]$n) { $s = ($s -replace ' \\n ', ' / '); if ($s.Length -gt $n) { return $s.Substring(0, $n) + "..." }; return $s }
# A window of $n characters around the rarest key word (else stem word) the passage holds.
function Window([string]$s, $key, $stem, [int]$n) {
  if ($s.Length -le $n) { return $s }
  $low = $s.ToLowerInvariant(); $best = -1; $bw = -1.0
  foreach ($set in @($key, $stem)) { foreach ($w in $set) { $i = $low.IndexOf($w); $v = [PsCore]::Idf[$w]; if ($i -ge 0 -and $v -gt $bw) { $bw = $v; $best = $i } }; if ($best -ge 0) { break } }
  if ($best -lt 0) { $best = 0 }
  $st = [Math]::Max(0, [Math]::Min($best - [int]($n / 3), $s.Length - $n))
  return $(if ($st -gt 0) { "..." } else { "" }) + $s.Substring($st, $n) + $(if ($st + $n -lt $s.Length) { "..." } else { "" })
}

$byLesson = [ordered]@{}; foreach ($l in $lessonObj.Keys) { $byLesson[$l] = New-Object System.Collections.Generic.List[string] }
$perLesson = @{}
foreach ($x in $toWriter) {
  $kt = $x.it.TKey; $st = $x.it.TStem
  $pu = @($unitPass | ForEach-Object { [pscustomobject]@{ p = $_; s = [PsCore]::PassageScore($kt, $st, $_.tok) } } | Sort-Object s -Descending | Select-Object -First 3)
  $po = @($otherPass | ForEach-Object { [pscustomobject]@{ p = $_; s = [PsCore]::PassageScore($kt, $st, $_.tok) } } | Sort-Object s -Descending | Select-Object -First 1)
  $lesson = $x.lesson
  if (-not $lesson -or -not $lessonObj.Contains($lesson)) { if ($pu.Count -and $pu[0].s -gt 0) { $lesson = $secLesson[$pu[0].p.sec] } else { $lesson = @($lessonObj.Keys)[0] } }
  $ob = $x.it.Obj
  $bl = @($bullets | Where-Object { $_.obj -eq $ob -or ($lessonObj[$lesson] -contains $_.obj) } | ForEach-Object {
    [double]$s = 0; foreach ($w in $_.tok) { if ($x.it.TAll.Contains($w)) { $s += [PsCore]::Idf[$w] } }; [pscustomobject]@{ b = $_; s = $s } } |
    Where-Object { $_.s -gt 0 } | Sort-Object s -Descending | Select-Object -First 3)
  $o = New-Object System.Collections.Generic.List[string]
  $o.Add("### Row $($x.row) | $($x.items) | objective $($x.obj) | lesson $lesson | $($x.type) | keys: $($x.keyL)")
  if ($x.also.Count) { $o.Add("SAME QUESTION: " + (($x.also | ForEach-Object { "row $($_.row) ($($_.items))" }) -join "; ") + ". One disposition covers them all (same-row).") }
  if ($x.fmt.Count) { $o.Add("FORMAT: " + ($x.fmt -join "; ")) }
  $o.Add((Cut $x.stem 1500))
  for ($i = 0; $i -lt $x.ch.Count; $i++) { $o.Add("$($x.letters[$i])) $($x.ch[$i])") }
  $o.Add("KEY: $($x.keyL) = $($x.keys -join ' | ')")
  if ($x.exp) { $o.Add("EXPLANATION: " + (Cut $x.exp 250)) }
  $k = 0
  foreach ($mm in $x.near) { $k++; if ($k -gt $Near) { break }; $q = $qs[$mm.Q]; $qi = $qinfo[$q.Id]
    $o.Add(("NEAR {0:N2}{1} {2} [{3}] {4} KEY: {5} | {6}" -f $mm.Rank, $(if ($mm.SameKey) { ' same-key' } else { '' }), $q.Id, $qi.section, $qi.objectives, (Cut $qi.key 100), (Cut $qi.stem 180))) }
  if (-not $x.near.Count) { $o.Add("NEAR none") }
  if ($bl.Count) { foreach ($b in $bl) { $o.Add("BULLET $($b.b.id): $($b.b.line)") } } else { $o.Add("BULLET none shares a word with the row (see the list at the top)") }
  foreach ($pp in $pu) { if ($pp.s -gt 0) { $o.Add(("READING {0} ({1:N0}): {2}" -f $pp.p.sec, $pp.s, (Window $pp.p.text $kt $st 360))) } }
  if ($po.Count -and $po[0].s -gt 0 -and (-not $pu.Count -or $po[0].s -gt 1.2 * $pu[0].s)) { $o.Add(("OTHER UNIT {0} ({1:N0}): {2}" -f $po[0].p.sec, $po[0].s, (Window $po[0].p.text $kt $st 300))) }
  $o.Add("")
  $byLesson[$lesson].AddRange($o); $perLesson[$lesson] = 1 + [int]$perLesson[$lesson]
}
foreach ($l in @($byLesson.Keys)) {
  if (-not $perLesson[$l]) { continue }
  $h = New-Object System.Collections.Generic.List[string]
  $h.Add("# Dossiers: Unit $Unit, lesson $l, $($perLesson[$l]) rows. Every bullet and detail line of the lesson's objectives:")
  foreach ($oid in $lessonObj[$l]) { $h.Add("# $oid $($objTitle[$oid])"); foreach ($b in ($bullets | Where-Object { $_.obj -eq $oid })) { $h.Add("#   $($b.id) $($b.line)") } }
  $h.Add("")
  $h.AddRange($byLesson[$l])
  [IO.File]::WriteAllLines("$Out\dossier-$l.txt", $h, $enc)
}

# ---- summary ----
$t1 = @($cout | Where-Object { $_ -match "`ttier 1$" }).Count; $us = @($cout | Where-Object { $_ -match "`tused$" }).Count
$sum = New-Object System.Collections.Generic.List[string]
$sum.Add("unit $Unit rows $rowsAll`: ledger $($fromLedger.Count), folded $($rowsL.Count - $leads.Count), cleared $($cout.Count - 1 - $fromLedger.Count) (used $us, tier 1 $t1), to writers $($toWriter.Count)")
foreach ($l in @($byLesson.Keys)) { if ($perLesson[$l]) { $sum.Add("  dossier-$l.txt: $($perLesson[$l]) rows") } }
[IO.File]::WriteAllLines("$Out\summary.txt", $sum, $enc)
$sum

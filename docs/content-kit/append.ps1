<#
  append.ps1 (content kit): appends checked new questions (a final.json) to a published question pack.
  Replaces the append agents of the Network+ Top off (2026-12-17).

    powershell -NoProfile -ExecutionPolicy Bypass -File append.ps1 -Scratch "<scratchpad>" -Exam network-plus -Unit 6.0 -Final "<scratchpad>\u06\final.json"
    ... the same with -Apply                       writes the pack in data\ and proves it

  1. Builds the question blocks with assemble.ps1, exactly as for any pack (key spread, field order, reference,
     origin), in its own folder <Out>\asm: spec.json from final.json (lessons in units.json order, slots in
     final.json order within each lesson), final.json as the draft, and copies of the pool, the practice exam
     index, and the raw text of the cited sections.
  2. Numbers the new questions above the highest id the pack has EVER had (git log -p of the pack, all refs,
     and the pack itself), so a dropped id is never used again.
  3. Inserts the blocks as text between the last question's origin line and its closing brace: nothing of the
     published pack is re-serialized, so git diff shows only added lines. Writes <Out>\expected-unit-NN.json,
     chunk-N.txt and anchor-N.txt (for applying by hand with the Edit tool), and ids.tsv.
  4. Checks: the expected file parses; it starts with the published text byte for byte (the header and every
     published question unchanged); the count is published + new; ids are unique; every question of final.json
     is there with the same stem, choices and keys as text, tags, reference, origin, and exhibit.
  5. With -Apply: checks that the pack in data\ is still the one it built on, writes the expected bytes over
     it, and proves the pack equals the expected file byte for byte, git diff removes no line, the count and the
     id range. Then run the content check on a test port (8081 to 8085, never 8080).

  -Ref <commit>  builds on the pack as it was at that commit (for proofs; never with -Apply).
  -Data <folder> the exam's packs for assemble.ps1's used-source check (default data\<exam>).
  -Check         only reports what assemble.ps1 finds (a lowercase negative in the asking sentence, a find phrase off
                 its line, a used source, ...) and builds nothing: run it on the fixer's merged drafts before the last
                 check round, so a problem goes back to the fixer, not to the append. The pack may differ from HEAD.
  Stops at the first problem. Writes only under -Out (default <Scratch>\append-<unit>), and with -Apply the one pack.
#>
param(
  [Parameter(Mandatory)][string]$Scratch,
  [Parameter(Mandatory)][string]$Unit,
  [ValidateSet('a-plus-core-1', 'network-plus', 'security-plus')][string]$Exam,
  [Parameter(Mandatory)][string]$Final,
  [string]$Out = "",
  [string]$Pool = "",
  [string]$Practice = "",
  [string]$Text = "",
  [string]$Ref = "",
  [string]$Data = "",
  [string]$Repo = "C:\CompTIA Website",
  [int]$PerChunk = 12,
  [switch]$Apply,
  [switch]$Check
)
$ErrorActionPreference = "Stop"
if (-not $Exam) { throw "-Exam is required: a-plus-core-1, network-plus, or security-plus" }
if ($Apply -and $Ref) { throw "-Apply builds on data\ only, never on -Ref" }
if ($Apply -and $Check) { throw "-Check builds nothing to apply: run it without -Apply" }
$prefix = @{ 'a-plus-core-1' = 'c1'; 'network-plus' = 'n'; 'security-plus' = 's' }[$Exam]
$utf8 = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$nn = '{0:D2}' -f [int]($Unit -replace '\.0$', '')
$rel = "data/$Exam/questions/unit-$nn.json"
$idRe = "$prefix-u$nn-q(\d{3})"
if (-not $Out) { $Out = Join-Path $Scratch "append-$Unit" }
if (-not $Pool) { $Pool = Join-Path $Scratch "pool" }
if (-not $Practice) { $Practice = Join-Path $Scratch "practice" }
if (-not $Text) { $Text = Join-Path $Scratch "text" }
if (-not $Data) { $Data = Join-Path $Repo "data\$Exam" }
function Invoke-RepoGit { $o = & git.exe -C $Repo @args; if ($LASTEXITCODE) { throw "git $($args -join ' ') failed" }; return $o }

# ---- the published pack ----
if ($Ref) { $pub = (Invoke-RepoGit show "${Ref}:$rel") -join "`n"; $pub += "`n" }
else {
  $bytes = [IO.File]::ReadAllBytes("$Repo\$rel")
  if ($bytes.Length -ge 3 -and $bytes[0] -eq 0xEF) { throw "the pack has a BOM" }
  $blobWT = (Invoke-RepoGit hash-object $rel).Trim(); $blobHead = (Invoke-RepoGit rev-parse "HEAD:$rel").Trim()
  if ($blobWT -ne $blobHead -and -not $Check) { throw "the pack in data\ ($blobWT) differs from HEAD ($blobHead): commit or report it first" }
  $pub = $utf8.GetString($bytes)
}
if ($pub.Contains("`r")) { throw "the published pack has CR characters" }
$tail = "`n    }`n  ]`n}`n"
if (-not $pub.EndsWith($tail)) { throw "the published pack does not end with its last question's closing brace and the array" }
$body = $pub.Substring(0, $pub.Length - $tail.Length)
$anchor = $body.Substring($body.LastIndexOf("`n") + 1)
if ($anchor -notmatch '^      "origin": \{ .* \}$') { throw "the last question does not end with its origin line: $anchor" }
$p = $pub | ConvertFrom-Json
$np = @($p.questions).Count

# ---- the first new id: above every id the pack has ever had ----
$hist = if ($Ref) { Invoke-RepoGit log -p $Ref -- $rel } else { Invoke-RepoGit log -p --all -- $rel }
$max = 0
foreach ($m in [regex]::Matches((($hist -join "`n") + "`n" + $pub), $idRe)) { $v = [int]$m.Groups[1].Value; if ($v -gt $max) { $max = $v } }
$first = $max + 1
"published: $np questions; highest id ever: $prefix-u$nn-q$('{0:D3}' -f $max); first new id: $prefix-u$nn-q$('{0:D3}' -f $first)"

# ---- 1. build the blocks with assemble.ps1 ----
$asm = Join-Path $Out "asm"
if (Test-Path $asm) { Remove-Item $asm -Recurse -Force -Confirm:$false }
New-Item -ItemType Directory -Force "$asm\work", "$asm\pool", "$asm\practice", "$asm\text" | Out-Null
$fin = [IO.File]::ReadAllText($Final, $utf8) | ConvertFrom-Json
$drafts = @($fin.questions)
if (-not $drafts.Count) { throw "$Final has no questions" }
$units = [IO.File]::ReadAllText("$Repo\data\$Exam\units.json", $utf8) | ConvertFrom-Json
$u = $units.units | Where-Object { $_.id -eq $Unit }; if (-not $u) { throw "unit $Unit is not in units.json" }
$secLesson = @{}; foreach ($l in $u.subunits) { foreach ($s in $l.sections) { $secLesson[$s.id] = $l.id } }
$spec = [ordered]@{}
foreach ($l in $u.subunits) { $sl = @($drafts | Where-Object { $secLesson[$_.reference.section] -eq $l.id } | ForEach-Object { [ordered]@{ slot = $_.slot } }); if ($sl.Count) { $spec[$l.id] = $sl } }
$placed = 0; foreach ($k in $spec.Keys) { $placed += $spec[$k].Count }
if ($placed -ne $drafts.Count) { throw "$($drafts.Count - $placed) drafts cite a section outside Unit $Unit" }
$slots = @($drafts | ForEach-Object { $_.slot }); if (@($slots | Sort-Object -Unique).Count -ne $slots.Count) { throw "final.json repeats a slot" }
[IO.File]::WriteAllText("$asm\spec.json", (ConvertTo-Json -InputObject ([ordered]@{ lessons = $spec }) -Depth 6), $utf8)
Copy-Item $Final "$asm\work\draft-final.json"
Copy-Item "$Pool\*.txt" "$asm\pool\"; if (Test-Path "$Pool\All-repeats.tsv") { Copy-Item "$Pool\All-repeats.tsv" "$asm\pool\" }
Get-ChildItem $Practice -Filter "practice-*.tsv" -ErrorAction SilentlyContinue | Copy-Item -Destination "$asm\practice\"
foreach ($s in @($drafts | ForEach-Object { $_.reference.section } | Sort-Object -Unique)) { if (Test-Path "$Text\$s.raw.txt") { Copy-Item "$Text\$s.raw.txt" "$asm\text\" } else { throw "no raw text for section $s under $Text" } }
$kitAsm = Join-Path $PSScriptRoot "assemble.ps1"; if (-not (Test-Path $kitAsm)) { $kitAsm = "$Repo\docs\content-kit\assemble.ps1" }
$alog = & powershell -NoProfile -ExecutionPolicy Bypass -File $kitAsm -Scratch $asm -Exam $Exam -Unit $Unit -Data $Data 2>&1
[IO.File]::WriteAllLines("$Out\assemble.log", [string[]]@($alog | ForEach-Object { "$_" }), $utf8)
$apath = "$asm\packs\unit-$nn.questions.json"
if (-not (Test-Path $apath)) { $alog | Select-Object -Last 15; throw "assemble.ps1 built no pack (see $Out\assemble.log)" }
$alines = @($alog | ForEach-Object { "$_" })
"assemble.ps1: " + (@($alines | Where-Object { $_ -match "^Questions:" }) -join " ")
# Every problem assemble.ps1 reports stops the append, but one known gap: it does not yet know a row of his keyed
# workbook ("XLS row N", a source since 2026-12-17) as an item, which the content check accepts.
$nprob = 0; foreach ($l in $alines) { if ($l -match "problems: (\d+)") { $nprob += [int]$Matches[1] } }
$known = @($alines | Where-Object { $_ -match "basedOn 'XLS row \d+' is not an item of pool" })
if ($known.Count) { "NOTE: $($known.Count) XLS row sources, which assemble.ps1 does not know yet (accepted)" }
if ($Check) {
  $plines = @($alines | Where-Object { $_ -match "^  \S" -and $_ -notmatch "basedOn 'XLS row \d+' is not an item of pool" })
  $neg = @($plines | Where-Object { $_ -match "asks a negative in lowercase" })
  $plines
  if (-not $plines.Count) { "check: 0 problems; nothing built"; return }
  "check: $($plines.Count) problems ($($neg.Count) a lowercase negative): fix the drafts, then check again; nothing built"; exit 1
}
if ($nprob -gt $known.Count) { $alines | Where-Object { $_ -match "problems: |^  \S" }; throw "assemble.ps1 reported problems: fix final.json (the input, never the pack) and run again" }

# ---- 2. renumber from q001 to the first new id ----
$a = [IO.File]::ReadAllText($apath, $utf8)
if ($a.Contains("`r")) { throw "the assembled pack has CR characters" }
$a = [regex]::Replace($a, $idRe, { param($m) "$prefix-u$nn-q{0:D3}" -f ([int]$m.Groups[1].Value + $first - 1) })
$idsAsm = [IO.File]::ReadAllLines("$asm\packs\ids.tsv", $utf8) | ForEach-Object { [regex]::Replace($_, $idRe, { param($m) "$prefix-u$nn-q{0:D3}" -f ([int]$m.Groups[1].Value + $first - 1) }) }

# ---- 3. cut the blocks as text and insert them ----
$al = $a -split "`n"
$start = [Array]::IndexOf($al, '  "questions": [')
if ($start -lt 0) { throw "no questions array in the assembled pack" }
$blocks = New-Object System.Collections.Generic.List[object]
$i = $start + 1
while ($i -lt $al.Count -and $al[$i] -ne '  ]') {
  if ($al[$i] -ne '    {') { throw "assembled pack line $($i + 1): expected '    {'" }
  $j = $i + 1; $inner = New-Object System.Collections.Generic.List[string]
  while ($al[$j] -ne '    }' -and $al[$j] -ne '    },') { $inner.Add($al[$j]); $j++ }
  if ($inner[0] -notmatch ('^      "id": "(' + $idRe + ')",$')) { throw "block at line $($i + 1) does not start with its id" }
  $bid = $Matches[1]
  if ($inner[$inner.Count - 1] -notmatch '^      "origin": \{ .* \}$') { throw "block $bid does not end with its origin line" }
  $blocks.Add([pscustomobject]@{ id = $bid; inner = ($inner -join "`n"); last = $inner[$inner.Count - 1] })
  $i = $j + 1
}
$expected = $body + (($blocks | ForEach-Object { "`n    },`n    {`n" + $_.inner }) -join '') + $tail
New-Item -ItemType Directory -Force $Out | Out-Null
Get-ChildItem $Out -Filter 'chunk-*.txt' | Remove-Item; Get-ChildItem $Out -Filter 'anchor-*.txt' | Remove-Item
$expPath = "$Out\expected-unit-$nn.json"
[IO.File]::WriteAllBytes($expPath, $utf8.GetBytes($expected))
$k = 0; $prev = $anchor
for ($b = 0; $b -lt $blocks.Count; $b += $PerChunk) {
  $k++; $part = @($blocks[$b..([Math]::Min($b + $PerChunk, $blocks.Count) - 1)])
  [IO.File]::WriteAllBytes("$Out\anchor-$k.txt", $utf8.GetBytes($prev))
  [IO.File]::WriteAllBytes("$Out\chunk-$k.txt", $utf8.GetBytes((($part | ForEach-Object { "`n    },`n    {`n" + $_.inner }) -join '')))
  if (([regex]::Matches($(if ($k -eq 1) { $pub } else { $expected }), [regex]::Escape($prev))).Count -ne 1) { throw "anchor-$k.txt is not unique" }
  $prev = $part[$part.Count - 1].last
}

# ---- 4. checks ----
$bad = New-Object System.Collections.Generic.List[string]
if (-not $expected.StartsWith($body)) { $bad.Add("the expected file does not start with the published text") }
$e = $expected | ConvertFrom-Json
function J($o) { ConvertTo-Json -InputObject $o -Depth 12 -Compress }
if ((J $e.pack) -cne (J $p.pack) -or $e.'$schema' -cne $p.'$schema') { $bad.Add("the header differs") }
for ($q = 0; $q -lt $np; $q++) { if ((J $e.questions[$q]) -cne (J $p.questions[$q])) { $bad.Add("published question $($p.questions[$q].id) differs") } }
if (@($e.questions).Count -ne $np + $drafts.Count) { $bad.Add("expected $($np + $drafts.Count) questions, found $(@($e.questions).Count)") }
$ids = @($e.questions | ForEach-Object { $_.id })
if (@($ids | Sort-Object -Unique).Count -ne $ids.Count) { $bad.Add("ids are not unique") }
$bySlot = @{}; foreach ($l in $idsAsm) { $c = $l -split "`t"; $bySlot[$c[1]] = $c[0] }
$byId = @{}; foreach ($q in $e.questions) { $byId[$q.id] = $q }
$caseOnly = @()
foreach ($d in $drafts) {
  $q = $byId[$bySlot[$d.slot]]; if (-not $q) { $bad.Add("$($d.slot) is not in the expected file"); continue }
  $tag = "$($d.slot) ($($q.id))"
  if ($q.stem -cne $d.stem.Trim()) { if ($q.stem -ieq $d.stem.Trim()) { $caseOnly += $tag } else { $bad.Add("$tag stem differs") } }
  $dc = @($d.choices | ForEach-Object { $_.text.Trim() }); $qc = @($q.choices | ForEach-Object { $_.text })
  if ($d.keepOrder -and ($dc -join '|') -cne ($qc -join '|')) { $bad.Add("$tag keepOrder choice order changed") }
  if ((($dc | Sort-Object) -join '|') -cne (($qc | Sort-Object) -join '|')) { $bad.Add("$tag choices differ") }
  $dk = @($d.answer | ForEach-Object { $x = $_; ($d.choices | Where-Object { $_.id -eq $x }).text.Trim() } | Sort-Object)
  $qk = @($q.answer | ForEach-Object { $x = $_; ($q.choices | Where-Object { $_.id -eq $x }).text } | Sort-Object)
  if (($dk -join '|') -cne ($qk -join '|')) { $bad.Add("$tag keys differ") }
  if ((@($d.objectives) -join ',') -ne (@($q.objectives) -join ',') -or (@($d.units) -join ',') -ne (@($q.units) -join ',')) { $bad.Add("$tag tags differ") }
  if ((($d.reference.find -replace '\s+', ' ').Trim()) -cne $q.reference.find -or $d.reference.section -ne $q.reference.section -or $d.reference.title -cne $q.reference.title) { $bad.Add("$tag reference differs") }
  if ($d.origin.basedOn -cne $q.origin.basedOn -or $d.origin.kind -cne $q.origin.kind) { $bad.Add("$tag origin differs") }
  if ([bool]$d.exhibit -ne [bool]$q.exhibit) { $bad.Add("$tag exhibit presence differs") } elseif ($d.exhibit -and ($d.exhibit.text -replace "`r", '').Trim() -cne $q.exhibit.text) { $bad.Add("$tag exhibit text differs") }
}
$t = New-Object System.Collections.Generic.List[string]; $t.Add("slot`tid`tbasedOn`tsection`tobjectives`tanswerCount`texhibit")
foreach ($d in $drafts) { $q = $byId[$bySlot[$d.slot]]; if ($q) { $t.Add("$($d.slot)`t$($q.id)`t$($q.origin.basedOn)`t$($q.reference.section)`t$(@($q.objectives) -join ',')`t$(@($q.answer).Count)`t$(if ($q.exhibit) { 'yes' } else { 'no' })") } }
[IO.File]::WriteAllLines("$Out\ids.tsv", $t, $utf8)
if ($caseOnly.Count) { "stems that assemble.ps1 changed only in letter case: $($caseOnly -join ', ')" }
"expected-unit-$nn.json: $($np + $blocks.Count) questions ($np published + $($blocks.Count) new, $($blocks[0].id) to $($blocks[$blocks.Count - 1].id)); chunks $k; problems $($bad.Count)"
if ($bad.Count) { $bad; throw "append not built: $($bad.Count) problems" }

# ---- 5. apply and prove ----
if (-not $Apply) { "not applied (no -Apply): $expPath"; return }
$blobNow = (Invoke-RepoGit hash-object $rel).Trim(); $blobHead = (Invoke-RepoGit rev-parse "HEAD:$rel").Trim()
if ($blobNow -ne $blobHead) { throw "the pack changed while the append was built; nothing written" }
[IO.File]::WriteAllBytes("$Repo\$rel", $utf8.GetBytes($expected))
$wt = [IO.File]::ReadAllBytes("$Repo\$rel"); $ex = [IO.File]::ReadAllBytes($expPath)
$same = $wt.Length -eq $ex.Length; if ($same) { for ($x = 0; $x -lt $wt.Length; $x++) { if ($wt[$x] -ne $ex[$x]) { $same = $false; break } } }
$ns = (Invoke-RepoGit diff --numstat -- $rel) -split "`t"
$j = $utf8.GetString($wt) | ConvertFrom-Json
"applied: pack equals expected byte for byte: $same; git diff added $($ns[0]), removed $($ns[1]); questions $(@($j.questions).Count) ($($j.questions[0].id) to $($j.questions[-1].id)); ids unique: $(@($j.questions.id | Sort-Object -Unique).Count -eq @($j.questions).Count)"
if (-not $same -or $ns[1] -ne '0') { throw "the applied pack failed its proof: restore it with the Edit tool from git show HEAD:$rel, never with git restore" }

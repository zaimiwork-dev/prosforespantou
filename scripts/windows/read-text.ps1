param([Parameter(Mandatory)][string]$In, [Parameter(Mandatory)][string]$Out, [string]$Lang = 'el', [int]$Part = 0, [int]$Parts = 1)
# Windows' own text reader over a folder of pictures: the words with their boxes, one JSON per
# picture. Used by src/scripts/paper-read.mjs. ASCII only: Windows PowerShell 5.1 reads this file.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Media.Ocr.OcrEngine, Windows.Foundation.UniversalApiContract, ContentType = WindowsRuntime]
[void][Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
[void][Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
[void][Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Wait-Op($op, [Type]$type) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); [void]$t.Wait(); $t.Result }
$engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language $Lang))
if (-not $engine) { Write-Error "this Windows cannot read '$Lang'"; exit 1 }
$i = 0
foreach ($f in (Get-ChildItem $In -File | Sort-Object Name)) {
  if (($i++ % $Parts) -ne $Part) { continue }
  $file = Wait-Op ([Windows.Storage.StorageFile]::GetFileFromPathAsync($f.FullName)) ([Windows.Storage.StorageFile])
  $stream = Wait-Op ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
  $dec = Wait-Op ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
  $bmp = Wait-Op ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
  $r = Wait-Op ($engine.RecognizeAsync($bmp)) ([Windows.Media.Ocr.OcrResult])
  $lines = @(foreach ($l in $r.Lines) { , @(foreach ($w in $l.Words) { @{ t = $w.Text; b = @([int]$w.BoundingRect.X, [int]$w.BoundingRect.Y, [int]($w.BoundingRect.X + $w.BoundingRect.Width), [int]($w.BoundingRect.Y + $w.BoundingRect.Height)) } }) })
  # TextAngle: how far the picture was turned to stand straight. The boxes are of the turned one.
  [System.IO.File]::WriteAllText((Join-Path $Out ($f.BaseName + '.json')), (ConvertTo-Json @{ angle = $(if ($null -eq $r.TextAngle) { 0 } else { [double]$r.TextAngle }); lines = $lines } -Depth 6 -Compress))
  $stream.Dispose()
}

param(
    [int]$Port = 8090
)

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$MimeTypes = @{
    '.html' = 'text/html; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.js'   = 'application/javascript; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.jpg'  = 'image/jpeg'
    '.jpeg' = 'image/jpeg'
    '.png'  = 'image/png'
    '.svg'  = 'image/svg+xml'
    '.glb'  = 'model/gltf-binary'
    '.gltf' = 'model/gltf+json'
    '.step' = 'application/step'
    '.stp'  = 'application/step'
    '.wasm' = 'application/wasm'
}

# Bind to 0.0.0.0 via TcpListener (no Admin URLACL needed) so both PC & phones on same Wi-Fi can access!
$Listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Any, $Port)
$Listener.Start()

$LanIps = [System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
    Where-Object { $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork -and $_.ToString() -notlike '127.*' -and $_.ToString() -notlike '169.254.*' } |
    ForEach-Object { $_.ToString() }

Write-Output "XIAKE Server listening on 0.0.0.0:$Port (Root: $Root)"
Write-Output "PC URL:    http://127.0.0.1:$Port/"
foreach ($ip in $LanIps) {
    Write-Output "Phone URL: http://${ip}:$Port/"
}

try {
    while ($true) {
        $Client = $Listener.AcceptTcpClient()
        try {
            $Client.ReceiveTimeout = 4000
            $Stream = $Client.GetStream()
            $Reader = New-Object System.IO.StreamReader($Stream, [System.Text.Encoding]::ASCII, $false, 1024, $true)
            $RequestLine = $Reader.ReadLine()
            if ([string]::IsNullOrWhiteSpace($RequestLine)) { $Client.Close(); continue }

            # Drain headers
            while ($true) {
                $Line = $Reader.ReadLine()
                if ([string]::IsNullOrEmpty($Line)) { break }
            }

            $Parts = $RequestLine.Split(' ')
            $RawUrl = if ($Parts.Length -ge 2) { $Parts[1] } else { '/' }
            $CleanPath = ($RawUrl -split '\?')[0]
            $CleanPath = [System.Uri]::UnescapeDataString($CleanPath).TrimStart('/')
            if ([string]::IsNullOrWhiteSpace($CleanPath)) { $CleanPath = 'index.html' }

            $FullPath = Join-Path $Root ($CleanPath -replace '/', '\')
            if ((Test-Path $FullPath) -and -not (Get-Item $FullPath).PSIsContainer) {
                $Ext = [System.IO.Path]::GetExtension($FullPath).ToLower()
                $Mime = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { 'application/octet-stream' }
                $Body = [System.IO.File]::ReadAllBytes($FullPath)
                $Header = "HTTP/1.1 200 OK`r`nContent-Type: $Mime`r`nContent-Length: $($Body.Length)`r`nCache-Control: no-cache`r`nConnection: close`r`n`r`n"
                $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
                $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
                $Stream.Write($Body, 0, $Body.Length)
            } else {
                $Body = [System.Text.Encoding]::UTF8.GetBytes("Not Found: $CleanPath")
                $Header = "HTTP/1.1 404 Not Found`r`nContent-Type: text/plain; charset=utf-8`r`nContent-Length: $($Body.Length)`r`nConnection: close`r`n`r`n"
                $HeaderBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
                $Stream.Write($HeaderBytes, 0, $HeaderBytes.Length)
                $Stream.Write($Body, 0, $Body.Length)
            }
            $Stream.Flush()
        } catch {
            # Ignore abrupt client disconnects
        } finally {
            $Client.Close()
        }
    }
} finally {
    $Listener.Stop()
}

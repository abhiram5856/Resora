# Configure RESORA local toolchain (JDK 17+ & Maven) for the current PowerShell session.
$ErrorActionPreference = "Stop"

$NetBeansJdk = "C:\Program Files\Apache NetBeans\jdk"
$AndroidJbr = "C:\Program Files\Android\Android Studio\jbr"
$NetBeansMvnBin = "C:\Program Files\Apache NetBeans\java\maven\bin"

if (Test-Path "$NetBeansJdk\bin\java.exe") {
    $env:JAVA_HOME = $NetBeansJdk
    $env:RESORA_JAVA_BIN = "$NetBeansJdk\bin\java.exe"
} elseif (Test-Path "$AndroidJbr\bin\java.exe") {
    $env:JAVA_HOME = $AndroidJbr
    $env:RESORA_JAVA_BIN = "$AndroidJbr\bin\java.exe"
}

if ($env:JAVA_HOME -and ($env:Path -notlike "*$env:JAVA_HOME\bin*")) {
    $env:Path = "$env:JAVA_HOME\bin;$env:Path"
}

if ((Test-Path "$NetBeansMvnBin\mvn.cmd") -and ($env:Path -notlike "*$NetBeansMvnBin*")) {
    $env:Path = "$NetBeansMvnBin;$env:Path"
}

Write-Host "JAVA_HOME=$env:JAVA_HOME"
Write-Host "RESORA_JAVA_BIN=$env:RESORA_JAVA_BIN"
& java -version
& mvn -version | Select-Object -First 2

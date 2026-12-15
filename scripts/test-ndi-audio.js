"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const ffmpeg = require("../src/core/media/runtime-paths").resolveMediaRuntime("ffmpeg");
const { StereoPcmMeter } = require("../src/core/audio/stereo-meter");
const { NdiAudioSource, audioFfmpegArgs } = require("../src/core/audio/ndi-audio-source");
const { checkNdiRuntime } = require("../src/core/ndi/ndi-capabilities");
const launcherPreflight = require("./check-ndi-audio");
assert.equal(launcherPreflight.checkNdiRuntime, checkNdiRuntime,
    "dev:ndi-test must import the native preflight without executing the CLI.");


let now = 1000;
const meter = new StereoPcmMeter(() => now);
const samples = Buffer.alloc(480 * 8);
for (let n = 0; n < 480; n++) {
    samples.writeFloatLE(0.5 * Math.sin(2 * Math.PI * n / 48), n * 8);
    samples.writeFloatLE(0.25 * Math.sin(2 * Math.PI * n / 48), n * 8 + 4);
}
meter.write(samples.subarray(0, 19));
meter.write(samples.subarray(19, 1707));
meter.write(samples.subarray(1707));
const measured = meter.snapshot();
assert.equal(measured.audioFrames, 480);
assert(measured.leftDb > measured.rightDb + 5,
    "Canais L/R devem ser medidos independentemente.");
assert(measured.leftDb > -12 && measured.leftDb < -8);
assert(measured.peakLeftDb > -7 && measured.peakLeftDb < -5);
now += 2000;
assert.equal(meter.snapshot().active, false);
assert.equal(meter.snapshot().leftDb, -60);
meter.reset();
assert.equal(meter.snapshot().audioFrames, 0);

const sourceStatus = new NdiAudioSource({
    sampleRate: 48000,
    channels: 2
});
sourceStatus.status = "FLOWING";
sourceStatus.audioBytesSent = samples.length;
sourceStatus.meter.write(samples);
const realProgramStatus = sourceStatus.snapshot();
assert.equal(
    realProgramStatus.active,
    true,
    "Medidor deve marcar PCM real do PROGRAM como ativo sem depender de ACK NDI."
);
assert.equal(
    realProgramStatus.routedToNdi,
    false,
    "PCM local pode estar ativo mesmo sem pipe NDI, como no DEV NULL SINK."
);
assert(
    realProgramStatus.leftDb > -20,
    "Snapshot do PROGRAM deve carregar o nível do PCM real."
);

const fallbackArgs = audioFfmpegArgs("file.mp4", null, 0, null);
assert.deepEqual(
    fallbackArgs.slice(fallbackArgs.indexOf("-map"), fallbackArgs.indexOf("-map") + 2),
    ["-map", "0:a:0"],
    "Mídias antigas sem audioStreamIndex devem usar a primeira faixa de áudio."
);

const args = audioFfmpegArgs("filme.mp4", 2, 11, 50);
assert.deepEqual(args.slice(args.indexOf("-map"), args.indexOf("-map") + 2),
    ["-map", "0:2"]);
assert(args.includes("48000"));
assert(args.includes("pcm_f32le"));
assert(args.includes("pipe:1"));
assert(args.includes("50.000"));
assert(args.includes("11.000"));

const remoteResumeArgs =
    audioFfmpegArgs(
        "https://example.com/vod.m3u8",
        null,
        11,
        30,
        48000,
        2,
        "hls",
        "",
        "",
        "",
        true
    );

assert(
    remoteResumeArgs.includes(
        "11.000"
    ),
    "Áudio do Input Web deve aplicar seek ao retomar um PAUSE."
);

const udpBridgeArgs =
    audioFfmpegArgs(
        "udp://127.0.0.1:32002?overrun_nonfatal=1&fifo_size=5000000",
        null,
        0,
        null,
        48000,
        2
    );

assert(
    !udpBridgeArgs.includes("-re"),
    "Áudio vindo da ponte VLC/UDP não pode receber -re novamente."
);
assert(
    udpBridgeArgs.includes("1000000") &&
    udpBridgeArgs.includes("500000") &&
    udpBridgeArgs.includes("aresample=async=1:first_pts=0"),
    "Áudio UDP deve usar probe curto e correção de deriva para acompanhar o vídeo."
);

const mono441 = audioFfmpegArgs("filme.mp4", 2, 0, null, 44100, 1);
assert(mono441.includes("44100"));
assert.deepEqual(
    mono441.slice(mono441.indexOf("-ac"), mono441.indexOf("-ac") + 2),
    ["-ac", "1"],
    "Perfil NDI mono deve alterar o PCM entregue ao sender."
);
const monoMeter = new StereoPcmMeter(() => now, 1);
const monoSamples = Buffer.alloc(40);
for (let i = 0; i < 10; i++) {
    monoSamples.writeFloatLE(0.25, i * 4);
}
monoMeter.write(monoSamples);
assert.equal(monoMeter.snapshot().channels, 1);
assert.equal(monoMeter.snapshot().leftDb, monoMeter.snapshot().rightDb);

const root = fs.mkdtempSync(path.join(os.tmpdir(), "santtos-ndi-audio-"));
try {
    if (process.platform === "win32") {
        const oldExe = path.join(root, "ndi_legacy.exe");
        fs.writeFileSync(oldExe, "OLD NDI VIDEO BINARY ONLY");
        const absentDll = path.join(root, "absent-runtime.dll");
        const legacy = checkNdiRuntime({
            requireModern: false,
            executablePath: oldExe,
            dllPath: absentDll
        });
        assert.equal(legacy.ok, true,
            "O playout anterior com runtime NDI global não deve parar por falta de DLL local.");
        assert.equal(legacy.modern, false);
        const qa = checkNdiRuntime({
            requireModern: true,
            executablePath: oldExe,
            dllPath: absentDll
        });
        assert.equal(qa.ok, false,
            "Bancada QA jamais pode iniciar um exe legado com o nome de fonte PROGRAM.");
    }
    const input = path.join(root, "tone.wav");
    execFileSync(ffmpeg, [
        "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "sine=frequency=1000:sample_rate=48000:duration=0.25",
        "-ac", "2", "-c:a", "pcm_s16le", "-y", input
    ], { windowsHide: true, timeout: 30000 });
    const pcm = execFileSync(ffmpeg,
        audioFfmpegArgs(input, 0, 0, null),
        { windowsHide: true, timeout: 30000, maxBuffer: 1048576 });
    const fallbackPcm = execFileSync(ffmpeg,
        audioFfmpegArgs(input, null, 0, null),
        { windowsHide: true, timeout: 30000, maxBuffer: 1048576 });
    assert.equal(fallbackPcm.length, pcm.length,
        "Fallback 0:a:0 deve decodificar a mesma faixa de uma mídia antiga.");
    assert.equal(pcm.length % 8, 0, "Audio PCM intercalado deve conter quadros L/R completos.");
    assert(pcm.length >= 10000, "FFmpeg precisa decodificar áudio real.");
    const decoded = new StereoPcmMeter();
    decoded.write(pcm);
    assert(decoded.snapshot().leftDb > -55);
    assert(decoded.snapshot().rightDb > -55);
    const source = fs.readFileSync(
        path.join(__dirname, "../src/core/ndi/ndi_test.cpp"), "utf8");
    const buildScript = fs.readFileSync(
        path.join(__dirname, "build-ndi.cmd"), "utf8");
    assert(buildScript.includes("/MT") &&
        buildScript.includes("/D NOMINMAX"),
        "Sender NDI distribuível deve usar runtime MSVC estático.");
    assert(source.includes("NDIlib_send_send_audio_v3") &&
        source.includes("NDIlib_FourCC_audio_type_FLTP") &&
        source.includes("audio.channel_stride_in_bytes") &&
        source.includes("NDI AUDIO PIPE READY:") &&
        source.includes('"NDI AUDIO ACTIVE: FLTP "') &&
        source.includes("--audio-rate") &&
        source.includes("--audio-channels") &&
        source.includes("DYNAMIC_PROFILE_V1"),
        "O sender nativo deve enviar FLTP v3 com sample rate/canais do perfil e confirmar o primeiro PCM.");

    assert(source.includes('arg == "--capabilities"') &&
        source.indexOf('arg == "--capabilities"') <
        source.indexOf("NDIlib_initialize()"),
        "Verificação de recursos não pode criar uma fonte NDI por acidente.");
    const mainSource = fs.readFileSync(
        path.join(__dirname, "../src/main/program-runtime.js"), "utf8"
    );
    assert(mainSource.includes("Number.isSafeInteger(programState.audioStreamIndex)") &&
        mainSource.includes("audioStreamIndex") &&
        mainSource.includes("Boolean(item.audioCodec)"),
        "Playout deve recuperar áudio de mídias antigas sem índice salvo e reanalisá-las.");
    assert(
        mainSource.includes("onPcmData:") &&
        mainSource.includes("sendProgramAudioPcm") &&
        mainSource.includes("pcmStream, pipePath: ''"),
        "PCM real do PROGRAM deve alimentar monitor local mesmo sem pipe NDI."
    );

    console.log("NDI AUDIO QA: APROVADO — PCM dinâmico 44.1/48 kHz, mono/stereo, cortes e contrato do sender.");
} finally {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

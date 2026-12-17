"""把单声道或立体声里的背景音乐拿掉，只留下人声。

用 UVR 的 MDX 人声模型，只依赖 numpy 和 onnxruntime，不需要整套 torch。
"""

import sys
import wave

import numpy as np

N_FFT = 6144
HOP = 1024
DIM_F = 3072
DIM_T = 256
COMPENSATE = 1.035
OVERLAP = 0.25
SAMPLE_RATE = 44100


def hann(n):
    return (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n, dtype=np.float32) / n)).astype(np.float32)


def stft(waves, window):
    # waves: [batch, time]，对齐 torch.stft(center=True, return_complex, periodic hann)
    pad = N_FFT // 2
    padded = np.pad(waves, ((0, 0), (pad, pad)), mode="reflect")
    frames = 1 + (padded.shape[1] - N_FFT) // HOP
    starts = HOP * np.arange(frames)
    index = starts[:, None] + np.arange(N_FFT)[None, :]
    spec = np.fft.rfft(padded[:, index] * window, axis=-1)
    return np.moveaxis(spec, 1, 2)


def istft(spec, window):
    # spec: [batch, freq, frames]
    batch, _freq, frames = spec.shape
    length = N_FFT + HOP * (frames - 1)
    out = np.zeros((batch, length), dtype=np.float32)
    weight = np.zeros(length, dtype=np.float32)
    for i in range(frames):
        frame = np.fft.irfft(spec[:, :, i], n=N_FFT).astype(np.float32) * window
        start = i * HOP
        out[:, start:start + N_FFT] += frame
        weight[start:start + N_FFT] += window * window
    usable = weight > 1e-8
    out[:, usable] /= weight[usable]
    pad = N_FFT // 2
    return out[:, pad:-pad]


def spectrum(waves, window):
    # waves: [batch, 2, time] -> [batch, 4, dim_f, frames]
    left = stft(waves[:, 0], window)
    right = stft(waves[:, 1], window)
    stacked = np.stack([left.real, left.imag, right.real, right.imag], axis=1)
    return stacked[:, :, :DIM_F, :].astype(np.float32)


def waveform(spec, window):
    # spec: [batch, 4, dim_f, frames] -> [batch, 2, time]
    freq = N_FFT // 2 + 1
    full = np.zeros((spec.shape[0], 4, freq, spec.shape[-1]), dtype=np.float32)
    full[:, :, :spec.shape[2], :] = spec
    left = full[:, 0] + 1j * full[:, 1]
    right = full[:, 2] + 1j * full[:, 3]
    return np.stack([istft(left, window), istft(right, window)], axis=1)


def read_wav(path):
    with wave.open(path, "rb") as handle:
        if handle.getframerate() != SAMPLE_RATE or handle.getnchannels() != 2 or handle.getsampwidth() != 2:
            raise SystemExit("需要 44100 赫兹、双声道、16 位的 wav")
        frames = handle.getnframes()
        pcm = np.frombuffer(handle.readframes(frames), dtype=np.int16).astype(np.float32) / 32768
    audio = pcm.reshape(-1, 2).T
    return np.ascontiguousarray(audio)


def write_wav(path, audio):
    clipped = np.clip(audio, -1, 1)
    pcm = (clipped.T.reshape(-1) * 32767).astype(np.int16)
    with wave.open(path, "wb") as handle:
        handle.setnchannels(2)
        handle.setsampwidth(2)
        handle.setframerate(SAMPLE_RATE)
        handle.writeframes(pcm.tobytes())


def predict(session, spec):
    negative = session.run(None, {"input": -spec})[0]
    positive = session.run(None, {"input": spec})[0]
    return negative * -0.5 + positive * 0.5


def separate(session, audio, window):
    trim = N_FFT // 2
    chunk = HOP * (DIM_T - 1)
    step = max(1, int((1 - OVERLAP) * chunk))
    pad = chunk - (audio.shape[-1] % chunk)
    mixture = np.concatenate(
        [np.zeros((2, trim), dtype=np.float32), audio, np.zeros((2, pad + trim), dtype=np.float32)],
        axis=1,
    )
    result = np.zeros((2, mixture.shape[-1]), dtype=np.float32)
    divider = np.zeros(mixture.shape[-1], dtype=np.float32)
    for start in range(0, mixture.shape[-1], step):
        end = min(start + chunk, mixture.shape[-1])
        piece = mixture[:, start:end]
        actual = piece.shape[-1]
        if actual < chunk:
            piece = np.concatenate([piece, np.zeros((2, chunk - actual), dtype=np.float32)], axis=1)
        spec = spectrum(piece[None, :, :], window)
        spec[:, :, :3, :] = 0
        vocal = waveform(predict(session, spec), window)[0]
        windowed = np.hanning(actual).astype(np.float32)
        result[:, start:start + actual] += vocal[:, :actual] * windowed
        divider[start:start + actual] += windowed
    usable = divider > 1e-8
    result[:, usable] /= divider[usable]
    vocal = result[:, trim:trim + audio.shape[-1]]
    return vocal * COMPENSATE


def check_stft():
    window = hann(N_FFT)
    rate = SAMPLE_RATE
    t = np.arange(rate, dtype=np.float32) / rate
    left = 0.2 * np.sin(2 * np.pi * 440 * t)
    right = 0.2 * np.sin(2 * np.pi * 660 * t)
    waves = np.stack([left, right])
    back = waveform(spectrum(waves[None, :, :], window), window)[0]
    usable = min(back.shape[-1], waves.shape[-1])
    err = back[:, :usable] - waves[:, :usable]
    signal = np.mean(waves ** 2)
    noise = np.mean(err ** 2) + 1e-12
    snr = 10 * np.log10(signal / noise)
    print(f"stft-snr {snr:.1f}")
    if snr < 40:
        raise SystemExit("频谱来回转换差得太多")


def main():
    if len(sys.argv) == 2 and sys.argv[1] == "--check-stft":
        check_stft()
        return
    if len(sys.argv) != 4:
        raise SystemExit("用法: vocal_mdx.py 输入.wav 输出.wav 模型.onnx")
    source, dest, model = sys.argv[1:]
    import onnxruntime as ort
    window = hann(N_FFT)
    audio = read_wav(source)
    options = ort.SessionOptions()
    options.log_severity_level = 3
    try:
        session = ort.InferenceSession(model, sess_options=options, providers=["CoreMLExecutionProvider", "CPUExecutionProvider"])
    except Exception:
        session = ort.InferenceSession(model, sess_options=options, providers=["CPUExecutionProvider"])
    vocal = separate(session, audio, window)
    write_wav(dest, vocal)


if __name__ == "__main__":
    main()

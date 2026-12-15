import { spawn } from 'node:child_process';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { pipeline } from 'node:stream/promises';

// 在导航前安装分路，只录制页面发往扬声器的声音，不访问系统麦克风。
export async function prepare(page) {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    let output, recorder, active = false, startTime;
    function listen() {
      if (!output || !active || recorder) return;
      recorder = new MediaRecorder(output.stream, {mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 160000});
      recorder.start();
      startTime = Date.now();
    }
    AudioNode.prototype.connect = function (target, ...args) {
      if (target === this.context.destination) {
        output ??= this.context.createMediaStreamDestination();
        connect.call(this, output);
        listen();
      }
      return connect.call(this, target, ...args);
    };
    window.gameCapture = {
      start() {
        active = true;
        listen();
        return Date.now();
      },
      stop() {
        active = false;
        if (!recorder) return;
        return new Promise((resolve, reject) => {
          recorder.onerror = e => reject(e.error);
          recorder.ondataavailable = e => {
            const reader = new FileReader();
            reader.onerror = () => reject(reader.error);
            reader.onload = () => resolve({startTime, data: reader.result.split(',')[1]});
            reader.readAsDataURL(e.data);
          };
          recorder.stop();
          recorder = undefined;
        });
      },
    };
  });
}

const fps = 30;

async function encode(path, frames, audio, startTime) {
  const track = path + '.' + randomUUID() + '.webm';
  await mkdir(dirname(path), {recursive: true});
  if (audio) await writeFile(track, Buffer.from(audio.data, 'base64'), {flag: 'wx'});
  try {
    const delay = audio ? Math.max(0, audio.startTime - startTime) : 0;
    const process = spawn('ffmpeg.exe', [
      '-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-vcodec', 'mjpeg', '-i', 'pipe:0',
      ...(audio ? ['-i', track] : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo']),
      '-af', 'adelay=' + delay + ':all=1,apad', '-t', String(frames.length / fps),
      '-c:v', 'libx264', '-crf', '17', '-preset', 'fast', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', path,
    ], {windowsHide: true});
    let errors = '';
    process.stderr.on('data', chunk => { errors += chunk; });
    const done = new Promise((resolve, reject) => {
      process.on('error', reject);
      process.on('close', code => code ? reject(new Error('转码失败：' + errors)) : resolve());
    });
    const [result, input] = await Promise.allSettled([done, pipeline(frames, process.stdin)]);
    if (result.status === 'rejected') throw result.reason;
    if (input.status === 'rejected') throw input.reason;
  } finally {
    if (audio) await unlink(track);
  }
}

export async function record(page, path, play) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  let start, end, audio, first;
  const ready = new Promise(resolve => { first = resolve; });
  cdp.on('Page.screencastFrame', ({sessionId, metadata, data}) => {
    void cdp.send('Page.screencastFrameAck', {sessionId}).catch(() => {});
    const slot = start ? Math.max(0, Math.round((metadata.timestamp * 1000 - start) * fps / 1000)) : 0;
    frames[slot] = Buffer.from(data, 'base64');
    first();
  });
  try {
    await cdp.send('Page.startScreencast', {format: 'jpeg', quality: 93, maxWidth: 1280, maxHeight: 720});
    await Promise.race([ready, page.waitForTimeout(3000)]);
    if (!frames[0]) throw new Error('未收到浏览器合成帧');
    start = await page.evaluate(() => window.gameCapture?.start() ?? Date.now());
    try {
      await play();
    } finally {
      end = Date.now();
      audio = await page.evaluate(() => window.gameCapture?.stop());
    }
    await cdp.send('Page.stopScreencast');
  } finally {
    await cdp.detach();
  }
  // 逐张使用浏览器合成时间戳，卡顿区间保持上一帧，不加速或插值。
  frames.length = Math.max(1, Math.round((end - start) * fps / 1000));
  const captured = frames.filter(Boolean).length;
  for (let i = 1; i < frames.length; i++) frames[i] ??= frames[i - 1];
  await encode(path, frames, audio, start);
  return {path, captured, frames: frames.length, fps, audio: !!audio};
}

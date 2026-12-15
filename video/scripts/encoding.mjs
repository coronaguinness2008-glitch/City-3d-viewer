import { execFileSync } from 'node:child_process'
import { openSync, readSync, closeSync } from 'node:fs'
import { writeFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'

export function settings(
  { aspect = '16:9', quality = '1080p', fps = '30', duration = '60', part, workers, join: combine },
  defaults = 2,
) {
  const [long, short] = quality === '1080p' ? [1920, 1080] : [1280, 720]
  if (!['16:9', '9:16'].includes(aspect) || !['720p', '1080p'].includes(quality))
    throw new Error('Use --aspect 16:9|9:16 and --quality 1080p|720p')
  const [width, height] = aspect === '16:9' ? [long, short] : [short, long]
  const rate = Number(fps),
    seconds = Number(duration)
  const count = rate * seconds
  const parallel = workers === undefined ? defaults : Number(workers)
  if (!Number.isInteger(parallel) || parallel < 2 || parallel > 4) throw new Error('Use 2 to 4 workers')
  if (
    !Number.isInteger(rate) ||
    rate < 1 ||
    rate > 60 ||
    !Number.isInteger(count) ||
    count < 1 ||
    seconds > 60
  )
    throw new Error('Expected 1..60 fps and an integral number of frames in (0,60] seconds')
  if (part !== undefined && combine !== undefined) throw new Error('Choose --part or --join')
  if (part !== undefined && !/^[1-9]\d*\/[1-9]\d*$/.test(part))
    throw new Error('Expected --part N/COUNT (1-based)')
  const [index, total] = part === undefined ? [1, Number(combine ?? 1)] : part.split('/').map(Number)
  if (!Number.isSafeInteger(total) || index < 1 || index > total || total < 1 || total > count)
    throw new Error('Invalid partition')
  const begin = combine ? 0 : Math.floor(((index - 1) * count) / total)
  const end = combine ? count : Math.floor((index * count) / total)
  return {
    width,
    height,
    fps: rate,
    frames: end - begin,
    begin,
    workers: parallel,
    parts: total,
    combine: combine !== undefined,
    name: part === undefined ? 'metropolis_breakdown.mp4' : partName(index),
  }
}
export const partName = (i) => 'part-' + String(i).padStart(4, '0') + '.mp4'
const ffmpeg = (args) =>
  execFileSync('ffmpeg', ['-nostdin', '-hide_banner', '-loglevel', 'warning', '-xerror', ...args], {
    stdio: 'inherit',
  })
export function encode(dir, output, { fps, frames }) {
  ffmpeg([
    '-framerate',
    String(fps),
    '-start_number',
    '0',
    '-i',
    join(dir, '%06d.png'),
    '-frames:v',
    String(frames),
    '-an',
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-crf',
    '17',
    '-preset',
    'medium',
    '-vf',
    'scale=out_color_matrix=bt709:out_range=tv',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-video_track_timescale',
    '90000',
    '-movflags',
    '+faststart',
    output,
  ])
}
export async function combine(dir, output, opts) {
  const entries = []
  for (let i = 1; i <= opts.parts; i++) {
    const file = partName(i)
    const n = Math.floor((i * opts.frames) / opts.parts) - Math.floor(((i - 1) * opts.frames) / opts.parts)
    verify(join(dir, file), { ...opts, frames: n })
    entries.push('file ' + file)
  }
  // Files are contiguous, closed GOPs with the same input cadence. No
  // second lossy transcode, and no dependence on job completion order.
  const list = join(dir, 'segments-' + process.pid + '.txt')
  await writeFile(list, entries.join('\n') + '\n', { flag: 'wx' })
  try {
    ffmpeg([
      '-f',
      'concat',
      '-safe',
      '1',
      '-i',
      list,
      '-map',
      '0:v:0',
      '-c:v',
      'copy',
      '-movflags',
      '+faststart',
      output,
    ])
  } finally {
    await unlink(list)
  }
}

export function verify(file, { width, height, fps, frames }) {
  const {
    streams: [stream],
  } = JSON.parse(
    execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'v:0',
        '-show_entries',
        'stream=codec_name,pix_fmt,width,height,nb_frames,r_frame_rate,duration',
        '-of',
        'json',
        file,
      ],
      { encoding: 'utf8' },
    ),
  )
  const [num, den] = stream.r_frame_rate.split('/').map(Number)
  if (
    stream.codec_name !== 'h264' ||
    stream.pix_fmt !== 'yuv420p' ||
    stream.width !== width ||
    stream.height !== height ||
    Number(stream.nb_frames) !== frames ||
    num / den !== fps ||
    !(Math.abs(Number(stream.duration) - frames / fps) < 0.001)
  )
    throw new Error('MP4 verification failed ' + JSON.stringify(stream))
  const header = Buffer.alloc(4096)
  const fd = openSync(file, 'r')
  try {
    readSync(fd, header, 0, header.length, 0)
  } finally {
    closeSync(fd)
  }
  const moov = header.indexOf('moov'),
    mdat = header.indexOf('mdat')
  if (moov < 0 || (mdat >= 0 && mdat < moov)) throw new Error('Expected a fast-start MP4')
  return stream
}

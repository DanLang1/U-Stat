/**
 * IMA ADPCM takes a quarter of the space, because it stores each sample as a 4-bit step from the one
 * before. Each block can be unpacked on its own; `recording.go` in the backend does that.
 */
export const CODE_BITS = 4;
export const BLOCK_BYTES = 256;
const BLOCK_HEADER_BYTES = 4;
/** One in the block's header, then two in each byte. */
export const BLOCK_SAMPLES = 1 + 2 * (BLOCK_BYTES - BLOCK_HEADER_BYTES);

const STEP_SIZES = [
  7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73,
  80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494,
  544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499,
  2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487,
  12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
];
/** Big steps make the next ones bigger, so the step size follows how loud the speech is. */
const STEP_INDEX_CHANGES = [-1, -1, -1, -1, 2, 4, 6, 8];

/** Added to the code of a step down. */
const DOWN = 8;
const MAX_QUARTER_STEPS = 7;

/**
 * Compresses 16-bit samples as they come in. Returns the blocks that are full; the other samples
 * wait for the next ones.
 */
export function createSpeechCompressor() {
  let waitingSamples = new Int16Array();
  let stepIndex = 0;

  return (newSamples: Int16Array): Uint8Array<ArrayBuffer> => {
    const samples = new Int16Array(waitingSamples.length + newSamples.length);
    samples.set(waitingSamples);
    samples.set(newSamples, waitingSamples.length);

    const blockCount = Math.floor(samples.length / BLOCK_SAMPLES);
    const blocks = new Uint8Array(blockCount * BLOCK_BYTES);
    for (let block = 0; block < blockCount; block += 1) {
      stepIndex = writeBlock(
        blocks.subarray(block * BLOCK_BYTES, (block + 1) * BLOCK_BYTES),
        samples.subarray(block * BLOCK_SAMPLES, (block + 1) * BLOCK_SAMPLES),
        stepIndex,
      );
    }
    waitingSamples = samples.slice(blockCount * BLOCK_SAMPLES);
    return blocks;
  };
}

/** Returns the step index to start the next block with. */
function writeBlock(
  block: Uint8Array<ArrayBuffer>,
  samples: Int16Array,
  startStepIndex: number,
): number {
  let stepIndex = startStepIndex;
  // What this unpacks to so far. Every step starts from it, so rounding never adds up.
  let unpacked = samples[0];
  new DataView(block.buffer, block.byteOffset).setInt16(0, unpacked, true);
  block[2] = stepIndex;

  for (let index = 1; index < samples.length; index += 1) {
    const stepSize = STEP_SIZES[stepIndex];
    const change = samples[index] - unpacked;
    const isDown = change < 0;
    const quarterSteps = Math.min(MAX_QUARTER_STEPS, Math.floor((Math.abs(change) * 4) / stepSize));

    const code = isDown ? quarterSteps + DOWN : quarterSteps;
    const isFirstInByte = index % 2 === 1;
    block[BLOCK_HEADER_BYTES + ((index - 1) >> 1)] += isFirstInByte ? code : code << CODE_BITS;

    const unpackedChange = unpackQuarterSteps(quarterSteps, stepSize);
    unpacked = clamp(unpacked + (isDown ? -unpackedChange : unpackedChange), -32768, 32767);
    stepIndex = clamp(stepIndex + STEP_INDEX_CHANGES[quarterSteps], 0, STEP_SIZES.length - 1);
  }
  return stepIndex;
}

/** Rounds the way the format says, so unpacking gives the same number. */
const unpackQuarterSteps = (quarterSteps: number, stepSize: number) =>
  (stepSize >> 3) +
  (quarterSteps & 4 ? stepSize : 0) +
  (quarterSteps & 2 ? stepSize >> 1 : 0) +
  (quarterSteps & 1 ? stepSize >> 2 : 0);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

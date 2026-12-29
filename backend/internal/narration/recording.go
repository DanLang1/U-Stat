package narration

import (
	"encoding/binary"
	"errors"
	"slices"
)

var ErrUnsupportedAudio = errors.New("unsupported or empty audio")

// Recording is a WAV file of 16-bit mono speech.
type Recording struct {
	Audio []byte
}

const (
	sampleRate  = 16000
	sampleBytes = 2
	pcmFormat   = 1
)

// The app sends speech as IMA ADPCM, which stores each sample as a 4-bit step from the one before.
const (
	imaADPCMFormat    = 0x11
	uploadHeaderBytes = 48
	blockBytes        = 256
	blockHeaderBytes  = 4
	blockSamples      = 1 + 2*(blockBytes-blockHeaderBytes)
)

// UnpackRecording reads a WAV file as compressed by the app.
func UnpackRecording(upload []byte) (Recording, error) {
	if len(upload) <= uploadHeaderBytes || (len(upload)-uploadHeaderBytes)%blockBytes != 0 {
		return Recording{}, ErrUnsupportedAudio
	}
	isCompressedWAV := string(upload[:4]) == "RIFF" && string(upload[8:16]) == "WAVEfmt " &&
		binary.LittleEndian.Uint16(upload[20:]) == imaADPCMFormat
	if !isCompressedWAV {
		return Recording{}, ErrUnsupportedAudio
	}

	blocks := upload[uploadHeaderBytes:]
	samples := make([]int16, 0, len(blocks)/blockBytes*blockSamples)
	for block := range slices.Chunk(blocks, blockBytes) {
		samples = appendBlockSamples(samples, block)
	}
	audio, err := buildWAV(samples)
	return Recording{Audio: audio}, err
}

var (
	stepSizes = []int{
		7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80,
		88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598,
		658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327,
		3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289,
		16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767,
	}
	// Big steps make the next ones bigger, so the step size follows how loud the speech is.
	stepIndexChanges = []int{-1, -1, -1, -1, 2, 4, 6, 8}
)

func appendBlockSamples(samples []int16, block []byte) []int16 {
	sample := int16(binary.LittleEndian.Uint16(block)) //nolint:gosec // G115: the bits of a signed sample.
	stepIndex := min(int(block[2]), len(stepSizes)-1)
	samples = append(samples, sample)
	for _, codes := range block[blockHeaderBytes:] {
		for _, code := range [2]byte{codes & 0x0f, codes >> 4} {
			sample = applyStep(sample, code, stepSizes[stepIndex])
			stepIndex = min(max(stepIndex+stepIndexChanges[code&7], 0), len(stepSizes)-1)
			samples = append(samples, sample)
		}
	}
	return samples
}

// applyStep reads a code as a sign and a number of quarter steps, and moves to the middle of that
// quarter.
func applyStep(sample int16, code byte, stepSize int) int16 {
	change := stepSize >> 3
	if code&4 != 0 {
		change += stepSize
	}
	if code&2 != 0 {
		change += stepSize >> 1
	}
	if code&1 != 0 {
		change += stepSize >> 2
	}
	if code&8 != 0 {
		change = -change
	}
	return int16(min(max(int(sample)+change, -1<<15), 1<<15-1)) //nolint:gosec // G115: capped to fit.
}

func buildWAV(samples []int16) ([]byte, error) {
	dataBytes := len(samples) * sampleBytes
	header := struct {
		RIFF         [4]byte
		RemainingLen uint32
		WAVEfmt      [8]byte
		FormatLen    uint32
		Format       uint16
		Channels     uint16
		SampleRate   uint32
		ByteRate     uint32
		FrameBytes   uint16
		SampleBits   uint16
		Data         [4]byte
		DataLen      uint32
	}{
		RIFF:         [4]byte{'R', 'I', 'F', 'F'},
		RemainingLen: uint32(36 + dataBytes), //nolint:gosec // G115: uploads are capped far below 4 GB.
		WAVEfmt:      [8]byte{'W', 'A', 'V', 'E', 'f', 'm', 't', ' '},
		FormatLen:    16,
		Format:       pcmFormat,
		Channels:     1,
		SampleRate:   sampleRate,
		ByteRate:     sampleRate * sampleBytes,
		FrameBytes:   sampleBytes,
		SampleBits:   sampleBytes * 8,
		Data:         [4]byte{'d', 'a', 't', 'a'},
		DataLen:      uint32(dataBytes), //nolint:gosec // G115: as above.
	}
	wav, err := binary.Append(nil, binary.LittleEndian, header)
	if err != nil {
		return nil, err
	}
	return binary.Append(wav, binary.LittleEndian, samples)
}

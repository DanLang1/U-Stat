import { File, Paths } from 'expo-file-system';

export const getNarrationAudioFile = (fileName: string) => new File(Paths.document, fileName);

/**
 * Moves a finished recording out of the cache, which the system can clear, so a failed upload or an
 * app restart does not lose it.
 */
export async function saveNarrationAudio(fileName: string, recordingUri: string) {
  await new File(recordingUri).move(getNarrationAudioFile(fileName));
}

export function deleteNarrationAudio(fileName: string) {
  getNarrationAudioFile(fileName).delete();
}

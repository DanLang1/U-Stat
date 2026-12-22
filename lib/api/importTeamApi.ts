import { getUstatApiUrl } from '@/lib/api/ustatApi';
import { NameFormatOption } from '@/lib/import-team/types';

export type ImportTeamApiRawResponse = {
  requestUrl: string;
  status: number;
  ok: boolean;
  responseText: string;
};

export async function callImportTeamApi(
  teamLink: string,
  nameFormat: NameFormatOption,
): Promise<ImportTeamApiRawResponse> {
  const query = `?url=${encodeURIComponent(teamLink)}&format=${encodeURIComponent(nameFormat)}`;
  const requestUrl = `${getUstatApiUrl()}/scrape${query}`;

  const response = await fetch(requestUrl);

  return {
    requestUrl,
    status: response.status,
    ok: response.ok,
    responseText: await response.text(),
  };
}

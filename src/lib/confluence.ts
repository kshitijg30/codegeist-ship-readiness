import api, { route } from '@forge/api';

export interface ConfluencePage {
  id: string;
  title: string;
  url: string;
  text: string; // storage body flattened to text
}

// Fetch a Confluence page body (v2 API) and flatten its storage XHTML to text.
export async function getPage(pageId: string): Promise<ConfluencePage | null> {
  const res = await api
    .asUser()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`);
  if (!res.ok) return null;
  const data: any = await res.json();
  const storage: string = data?.body?.storage?.value ?? '';
  return {
    id: String(data.id),
    title: data.title ?? `Page ${pageId}`,
    url: data._links?.webui ? `/wiki${data._links.webui}` : `/wiki/pages/${pageId}`,
    text: storageToText(storage),
  };
}

// Confluence storage format is XHTML with macros. We strip tags but keep the
// decision macro's "task"/"owner" hints visible so the analyzer can read them.
export function storageToText(storage: string): string {
  return storage
    // Confluence "decision" macro -> mark it so the analyzer can find it
    .replace(/<ac:structured-macro[^>]*ac:name="decision"[^>]*>/g, '\nDECISION: ')
    .replace(/<ri:user[^>]*ri:account-id="([^"]*)"[^>]*\/?>/g, '@$1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

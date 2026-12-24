// Turns CHANGELOG.md into what the What's new page shows. Residents never see the "For admins" part of a version.
export interface ReleaseNotes {
  version: string;
  /** As written in the file, such as "December 22, 2026". Missing until the version has been dated. */
  date?: string;
  intro: string;
  sections: { title: string; items: string[] }[];
}

const SHOWN = ['New', 'Improved', 'Fixed'];
const curly = (s: string) => s.replace(/'/g, '’');

export function releaseNotes(markdown: string): ReleaseNotes[] {
  return markdown.split(/^## /m).slice(1).flatMap((block) => {
    const [heading, ...rest] = block.split('\n');
    const h = /^(\d+(?:\.\d+)+)(?: \((.+)\))?$/.exec(heading.trim());
    if (!h) return []; // "Before 1.0"
    const [intro, ...parts] = rest.join('\n').split(/^### /m);
    const sections = parts.flatMap((part) => {
      const [title, ...lines] = part.split('\n');
      if (!SHOWN.includes(title.trim())) return [];
      const items = lines.filter((l) => l.startsWith('- ')).map((l) => curly(l.slice(2).trim()));
      return items.length ? [{ title: title.trim(), items }] : [];
    });
    return [{ version: h[1], ...(h[2] && h[2] !== 'not live yet' ? { date: h[2] } : {}), intro: curly(intro.trim()), sections }];
  });
}

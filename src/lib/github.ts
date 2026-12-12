/**
 * Small GitHub connection for the workspace. Everything talks to the REST API
 * directly from the browser with a personal access token. The token is stored
 * locally with the other preferences and never leaves this device except in
 * requests to api.github.com.
 */

import { getPref, setPref, type WorkspaceFile } from './storage';

export type GitConfig = {
  token: string;
  owner: string;
  repo: string;
  branch: string;
  /** Folder inside the repository that receives the files. */
  basePath: string;
};

export const EMPTY_GIT: GitConfig = {
  token: '',
  owner: '',
  repo: '',
  branch: 'main',
  basePath: 'yuga',
};

const PREF_KEY = 'git.config';
const API = 'https://api.github.com';

export async function loadGitConfig(): Promise<GitConfig> {
  const stored = await getPref<Partial<GitConfig>>(PREF_KEY, {});
  return { ...EMPTY_GIT, ...stored };
}

export async function saveGitConfig(config: GitConfig): Promise<void> {
  await setPref(PREF_KEY, config);
}

const headers = (token: string) => ({
  Accept: 'application/vnd.github+json',
  Authorization: `Bearer ${token}`,
  'X-GitHub-Api-Version': '2022-11-28',
});

async function request<T>(config: GitConfig, path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      ...headers(config.token),
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = (await response.json()) as { message?: string };
      if (body.message) detail = body.message;
    } catch {
      /* keep the status text */
    }
    throw new Error(detail);
  }
  return (await response.json()) as T;
}

export async function testConnection(config: GitConfig): Promise<string> {
  const user = await request<{ login: string }>(config, '/user');
  const repo = await request<{ full_name: string; default_branch: string }>(
    config,
    `/repos/${config.owner}/${config.repo}`,
  );
  return `${user.login} → ${repo.full_name}`;
}

/** UTF-8 safe base64 for the contents API. */
const toBase64 = (text: string) => {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const fromBase64 = (value: string) => {
  const binary = atob(value.replace(/\n/g, ''));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

export type RemoteFile = { content: string; sha: string } | null;

export async function readRemoteFile(
  config: GitConfig,
  path: string,
): Promise<RemoteFile> {
  try {
    const data = await request<{ content: string }>(
      config,
      `/repos/${config.owner}/${config.repo}/contents/${encodeURI(path)}?ref=${encodeURIComponent(config.branch)}`,
    );
    return { content: fromBase64(data.content), sha: '' };
  } catch {
    return null;
  }
}

/** Creates or updates one file and returns the new commit sha. */
export async function pushFile(
  config: GitConfig,
  path: string,
  content: string,
  message: string,
): Promise<string> {
  const url = `/repos/${config.owner}/${config.repo}/contents/${encodeURI(path)}`;
  let sha: string | undefined;
  try {
    const existing = await request<{ sha: string }>(
      config,
      `${url}?ref=${encodeURIComponent(config.branch)}`,
    );
    sha = existing.sha;
  } catch {
    /* the file does not exist yet */
  }
  const result = await request<{ commit: { sha: string } }>(config, url, {
    method: 'PUT',
    body: JSON.stringify({
      message,
      content: toBase64(content),
      branch: config.branch,
      ...(sha ? { sha } : {}),
    }),
  });
  return result.commit.sha;
}

/** Remote path of a workspace file inside the configured folder. */
export function remotePath(config: GitConfig, file: WorkspaceFile): string {
  const name = file.name.replace(/[\\/:*?"<>|]+/g, '-').trim() || file.id;
  const clean = config.basePath.replace(/^\/+|\/+$/g, '');
  return clean ? `${clean}/${name}` : name;
}

/** Text written to the repository for a workspace file. */
export function fileContent(file: WorkspaceFile): string {
  const data = file.data as { content?: unknown } | null;
  if (file.app === 'code' && typeof data?.content === 'string') return data.content;
  return JSON.stringify(file.data ?? null, null, 2);
}

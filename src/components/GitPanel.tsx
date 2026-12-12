import { useEffect, useMemo, useState } from 'react';
import { Github, GitBranch, Loader2, RefreshCw, UploadCloud, X } from 'lucide-react';
import type { WorkspaceFile } from '../lib/storage';
import { toast } from '../lib/toast';
import {
  EMPTY_GIT,
  fileContent,
  loadGitConfig,
  pushFile,
  readRemoteFile,
  remotePath,
  saveGitConfig,
  testConnection,
  type GitConfig,
} from '../lib/github';

type Status = 'unknown' | 'same' | 'changed' | 'new';

/**
 * Connects the workspace to one GitHub repository: pick a repo, check which
 * files differ from the branch and commit them with a message.
 */
export function GitPanel({
  files,
  onClose,
  onPushed,
}: {
  files: WorkspaceFile[];
  onClose: () => void;
  onPushed?: () => void;
}) {
  const [config, setConfig] = useState<GitConfig>(EMPTY_GIT);
  const [repoInput, setRepoInput] = useState('');
  const [status, setStatus] = useState<Record<string, Status>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('Update from Yuga');
  const [note, setNote] = useState('');
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    void loadGitConfig().then((stored) => {
      setConfig(stored);
      setRepoInput(stored.owner && stored.repo ? `${stored.owner}/${stored.repo}` : '');
      setConnected(!!(stored.token && stored.owner && stored.repo));
    });
  }, []);

  const update = (patch: Partial<GitConfig>) => setConfig((current) => ({ ...current, ...patch }));

  const readRepoInput = (value: string) => {
    setRepoInput(value);
    const [owner, repo] = value.split('/');
    update({ owner: (owner ?? '').trim(), repo: (repo ?? '').trim() });
  };

  const connect = async () => {
    if (!config.token || !config.owner || !config.repo) {
      setNote('Token and owner/repo are required.');
      return;
    }
    setBusy('connect');
    setNote('');
    try {
      const who = await testConnection(config);
      await saveGitConfig(config);
      setConnected(true);
      setNote(`Connected: ${who}`);
      toast('GitHub connected');
    } catch (error) {
      setConnected(false);
      setNote(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const checkFile = async (file: WorkspaceFile): Promise<Status> => {
    const remote = await readRemoteFile(config, remotePath(config, file));
    if (!remote) return 'new';
    return remote.content === fileContent(file) ? 'same' : 'changed';
  };

  const refreshAll = async () => {
    setBusy('refresh');
    try {
      const next: Record<string, Status> = {};
      for (const file of files) next[file.id] = await checkFile(file);
      setStatus(next);
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const pushOne = async (file: WorkspaceFile) => {
    setBusy(file.id);
    try {
      await pushFile(config, remotePath(config, file), fileContent(file), message || 'Update from Yuga');
      setStatus((current) => ({ ...current, [file.id]: 'same' }));
      setNote(`Pushed ${file.name}`);
      onPushed?.();
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const pushAll = async () => {
    setBusy('all');
    let count = 0;
    try {
      for (const file of files) {
        const state = status[file.id] ?? (await checkFile(file));
        if (state === 'same') continue;
        await pushFile(config, remotePath(config, file), fileContent(file), message || 'Update from Yuga');
        setStatus((current) => ({ ...current, [file.id]: 'same' }));
        count += 1;
      }
      setNote(count ? `Pushed ${count} file${count === 1 ? '' : 's'}` : 'Everything is up to date');
      onPushed?.();
    } catch (error) {
      setNote(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(null);
    }
  };

  const changedCount = useMemo(
    () => Object.values(status).filter((value) => value === 'changed' || value === 'new').length,
    [status],
  );

  const statusLabel: Record<Status, string> = {
    unknown: 'not checked',
    same: 'in sync',
    changed: 'modified',
    new: 'new',
  };

  return (
    <div className="git-panel" role="dialog" aria-label="Git and GitHub">
      <header className="git-head">
        <Github size={15} />
        <span className="git-title">Git · GitHub</span>
        <button className="iconbtn" onClick={onClose} title="Close">
          <X size={14} />
        </button>
      </header>

      <div className="git-body">
        <label className="git-field">
          <span>Repository</span>
          <input
            value={repoInput}
            placeholder="owner/repository"
            spellCheck={false}
            onChange={(event) => readRepoInput(event.target.value)}
          />
        </label>
        <label className="git-field">
          <span>Personal access token</span>
          <input
            type="password"
            value={config.token}
            placeholder="ghp_…"
            spellCheck={false}
            onChange={(event) => update({ token: event.target.value.trim() })}
          />
        </label>
        <div className="git-row">
          <label className="git-field">
            <span>Branch</span>
            <input
              value={config.branch}
              spellCheck={false}
              onChange={(event) => update({ branch: event.target.value.trim() || 'main' })}
            />
          </label>
          <label className="git-field">
            <span>Folder</span>
            <input
              value={config.basePath}
              placeholder="yuga"
              spellCheck={false}
              onChange={(event) => update({ basePath: event.target.value })}
            />
          </label>
        </div>
        <div className="git-row">
          <button className="btn sm primary" onClick={() => void connect()} disabled={busy !== null}>
            {busy === 'connect' ? <Loader2 size={12} className="spin" /> : <GitBranch size={12} />}
            {connected ? 'Reconnect' : 'Connect'}
          </button>
          <button
            className="btn sm"
            onClick={() => void refreshAll()}
            disabled={!connected || busy !== null || !files.length}
            title="Compare every file with the branch"
          >
            {busy === 'refresh' ? <Loader2 size={12} className="spin" /> : <RefreshCw size={12} />}
            Check status
          </button>
        </div>
        {note && <p className="git-note">{note}</p>}

        <label className="git-field">
          <span>Commit message</span>
          <input value={message} onChange={(event) => setMessage(event.target.value)} />
        </label>
        <button
          className="btn sm primary"
          onClick={() => void pushAll()}
          disabled={!connected || busy !== null || !files.length}
        >
          {busy === 'all' ? <Loader2 size={12} className="spin" /> : <UploadCloud size={12} />}
          Commit all{changedCount ? ` (${changedCount})` : ''}
        </button>

        <div className="git-files">
          {files.length === 0 && <p className="git-empty">No files to commit.</p>}
          {files.map((file) => {
            const state = status[file.id] ?? 'unknown';
            return (
              <div key={file.id} className={`git-file ${state}`}>
                <span className="git-file-name">{file.name}</span>
                <span className="git-file-status mono">{statusLabel[state]}</span>
                <button
                  className="btn xs"
                  onClick={() => void pushOne(file)}
                  disabled={!connected || busy !== null}
                >
                  {busy === file.id ? <Loader2 size={11} className="spin" /> : 'Push'}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

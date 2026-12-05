import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  RotateCw,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { getFile, putFile, type WorkspaceFile } from '../lib/storage';
import { download, slugify } from '../lib/utils';
import { toast } from '../lib/toast';
import { useProgressTask } from '../lib/progress';
import { picsExcerpt } from '../pics/model';
import { PICS_DEFAULTS, type PicsDoc } from '../pics/types';

type SaveState = 'saved' | 'saving' | 'dirty';

const SLIDERS: { key: keyof PicsDoc; label: string; min: number; max: number; step: number }[] = [
  { key: 'brightness', label: 'Helligkeit', min: 0, max: 2, step: 0.01 },
  { key: 'contrast', label: 'Kontrast', min: 0, max: 2, step: 0.01 },
  { key: 'saturation', label: 'Sättigung', min: 0, max: 2, step: 0.01 },
  { key: 'blur', label: 'Weichzeichnen', min: 0, max: 20, step: 0.1 },
  { key: 'grayscale', label: 'Graustufen', min: 0, max: 1, step: 0.01 },
  { key: 'sepia', label: 'Sepia', min: 0, max: 1, step: 0.01 },
];

const filterString = (doc: PicsDoc) =>
  `brightness(${doc.brightness}) contrast(${doc.contrast}) saturate(${doc.saturation}) blur(${doc.blur}px) grayscale(${doc.grayscale}) sepia(${doc.sepia})`;

export function PicsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [file, setFile] = useState<WorkspaceFile<PicsDoc> | null>(null);
  const [doc, setDoc] = useState<PicsDoc | null>(null);
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [imageVersion, setImageVersion] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const readyRef = useRef<string | null>(null);
  const dirtyRef = useRef(false);
  const latestRef = useRef<{ file: WorkspaceFile<PicsDoc> | null; doc: PicsDoc | null; title: string }>({
    file: null,
    doc: null,
    title: '',
  });

  useProgressTask('pics-doc', loading);

  useEffect(() => {
    if (!id) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getFile<PicsDoc>(id).then((f) => {
      if (cancelled) return;
      if (!f || f.app !== 'kalki') {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setFile(f);
      setDoc(f.data);
      setTitle(f.name);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Keep the source image in a detached element for canvas drawing/export.
  useEffect(() => {
    if (!doc?.src) {
      imageRef.current = null;
      return;
    }
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      setImageVersion((v) => v + 1);
    };
    image.src = doc.src;
    return () => {
      image.onload = null;
    };
  }, [doc?.src]);

  // Draw the image with the current adjustments.
  useEffect(() => {
    if (!doc?.src || !imageVersion) return;
    const image = imageRef.current;
    const canvas = canvasRef.current;
    if (!image || !canvas) return;

    const turned = doc.rotate === 90 || doc.rotate === 270;
    const width = turned ? image.naturalHeight : image.naturalWidth;
    const height = turned ? image.naturalWidth : image.naturalHeight;
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.rotate((doc.rotate * Math.PI) / 180);
    ctx.scale(doc.flipX ? -1 : 1, doc.flipY ? -1 : 1);
    ctx.filter = filterString(doc);
    ctx.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
    ctx.restore();
  }, [doc, imageVersion]);

  // Autosave.
  useEffect(() => {
    if (!file || !doc) return;
    if (readyRef.current !== file.id) {
      readyRef.current = file.id;
      return;
    }
    setSaveState('dirty');
    dirtyRef.current = true;
    const timer = window.setTimeout(async () => {
      setSaveState('saving');
      await putFile({
        ...file,
        name: title.trim() || 'Bild',
        data: doc,
        meta: { hasImage: !!doc.src, width: doc.width, height: doc.height },
      });
      dirtyRef.current = false;
      setSaveState('saved');
    }, 650);
    return () => window.clearTimeout(timer);
  }, [doc, title, file]);

  useEffect(() => {
    latestRef.current = { file, doc, title };
  }, [file, doc, title]);

  useEffect(() => {
    const flush = () => {
      const latest = latestRef.current;
      if (!dirtyRef.current || !latest.file || !latest.doc) return;
      if (readyRef.current !== latest.file.id) return;
      dirtyRef.current = false;
      void putFile({
        ...latest.file,
        name: latest.title.trim() || 'Bild',
        data: latest.doc,
        meta: { hasImage: !!latest.doc.src, width: latest.doc.width, height: latest.doc.height },
      });
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      flush();
    };
  }, []);

  const pickImage = (f: File) => {
    if (!f.type.startsWith('image/')) {
      toast('Bitte eine Bilddatei wählen', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const src = String(reader.result);
      const image = new Image();
      image.onload = () => {
        setDoc((current) => ({
          ...(current ?? { version: 1, rotate: 0, flipX: false, flipY: false, ...PICS_DEFAULTS }),
          src,
          width: image.naturalWidth,
          height: image.naturalHeight,
        } as PicsDoc));
        setImageVersion((v) => v + 1);
      };
      image.onerror = () => toast('Bild konnte nicht gelesen werden', 'error');
      image.src = src;
    };
    reader.readAsDataURL(f);
  };

  const patch = (changes: Partial<PicsDoc>) =>
    setDoc((current) => (current ? { ...current, ...changes } : current));

  const exportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (blob) download(slugify(title || 'bild') + '.png', blob, 'image/png');
    }, 'image/png');
  };

  if (notFound) {
    return (
      <main className="pics pics-empty">
        <span className="eyebrow">Pics</span>
        <h1>Bild nicht gefunden</h1>
        <button className="btn primary" onClick={() => navigate('/?app=pics')}>
          Zu Files
        </button>
      </main>
    );
  }

  if (loading || !doc) {
    return (
      <main className="pics pics-empty" aria-busy="true">
        <span className="eyebrow">Pics</span>
        <div className="page-loading-dots" aria-hidden>
          <i />
          <i />
          <i />
        </div>
      </main>
    );
  }

  const statusLabel =
    saveState === 'saved' ? 'gespeichert' : saveState === 'saving' ? 'speichert …' : 'ungespeichert';

  return (
    <div className="pics">
      <div className="gita-bar pics-bar">
        <button className="gita-back" onClick={() => navigate('/?app=pics')} title="Files · Dateien">
          <ArrowLeft size={16} />
        </button>
        <div className="gita-title">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Bild"
            aria-label="Bildname"
          />
        </div>
        <span className={`save-dot ${saveState === 'saving' ? 'saving' : ''}`} />
        <span className="pics-status mono">{statusLabel}</span>
        <span style={{ marginLeft: 'auto' }} />
        <button className="btn sm" onClick={() => imageInput.current?.click()}>
          <Upload size={13} /> Bild ersetzen
        </button>
        <button className="btn primary sm" onClick={exportPng} disabled={!doc.src}>
          <Download size={13} /> PNG
        </button>
      </div>

      <div className="pics-body">
        <div className="pics-stage">
          {doc.src ? (
            <canvas ref={canvasRef} className="pics-canvas" />
          ) : (
            <button
              className="pics-drop"
              onClick={() => imageInput.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) pickImage(f);
              }}
            >
              <ImagePlus size={26} />
              <span className="pics-drop-title">Bild wählen</span>
              <span className="pics-drop-sub mono">klicken oder hierher ziehen</span>
            </button>
          )}
        </div>

        <aside className="pics-panel">
          <div className="pics-panel-head mono">Anpassen</div>

          {SLIDERS.map((slider) => (
            <label className="pics-field" key={slider.key}>
              <span className="pics-field-label">
                {slider.label}
                <span className="mono">
                  {Number(doc[slider.key]).toFixed(slider.step < 0.1 ? 1 : 2)}
                </span>
              </span>
              <input
                type="range"
                min={slider.min}
                max={slider.max}
                step={slider.step}
                value={Number(doc[slider.key])}
                onChange={(e) => patch({ [slider.key]: Number(e.target.value) } as Partial<PicsDoc>)}
                disabled={!doc.src}
              />
            </label>
          ))}

          <div className="pics-panel-head mono" style={{ marginTop: 8 }}>
            Ausrichtung
          </div>
          <div className="pics-actions">
            <button
              className="pics-action"
              onClick={() => patch({ rotate: ((doc.rotate + 90) % 360) as PicsDoc['rotate'] })}
              disabled={!doc.src}
              title="90° drehen"
            >
              <RotateCw size={15} />
            </button>
            <button
              className="pics-action"
              onClick={() =>
                patch({ rotate: ((doc.rotate + 270) % 360) as PicsDoc['rotate'] })
              }
              disabled={!doc.src}
              title="90° zurück"
            >
              <RotateCcw size={15} />
            </button>
            <button
              className="pics-action"
              onClick={() => patch({ flipX: !doc.flipX })}
              disabled={!doc.src}
              title="Horizontal spiegeln"
            >
              <FlipHorizontal2 size={15} />
            </button>
            <button
              className="pics-action"
              onClick={() => patch({ flipY: !doc.flipY })}
              disabled={!doc.src}
              title="Vertikal spiegeln"
            >
              <FlipVertical2 size={15} />
            </button>
          </div>

          <button
            className="btn ghost sm"
            style={{ marginTop: 12 }}
            onClick={() =>
              patch({
                ...PICS_DEFAULTS,
                rotate: 0,
                flipX: false,
                flipY: false,
              })
            }
            disabled={!doc.src}
          >
            zurücksetzen
          </button>

          <div className="pics-info mono">
            {doc.src ? `${picsExcerpt(doc)} px · ${doc.rotate}°` : 'kein Bild geladen'}
          </div>
        </aside>
      </div>

      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) pickImage(f);
          e.target.value = '';
        }}
      />
    </div>
  );
}

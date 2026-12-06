import { useState } from 'react';
import { Clapperboard, Play, Plus, Trash2 } from 'lucide-react';
import { useUiText } from '../lib/i18n';
import { useDocStore } from './store';
import { sceneElements, sceneSteps, sceneTitle } from './scenes';
import type { CanvasScene, DocElement, SceneTransition } from './types';

const sceneName = (el: DocElement) => {
  if (el.type === 'note') return el.text.trim().split('\n')[0].slice(0, 28) || 'Notiz';
  if (el.type === 'code') return el.code.trim().split('\n')[0].slice(0, 28) || 'Code';
  if (el.type === 'table') return el.rows[0]?.join(' · ').slice(0, 28) || 'Tabelle';
  if (el.type === 'image') return 'Bild';
  return `${el.type[0].toUpperCase()}${el.type.slice(1)}`;
};

const TRANSITIONS: { value: SceneTransition; label: string }[] = [
  { value: 'move', label: 'Bewegt · Fahrt' },
  { value: 'jump', label: 'Sprung · Fade' },
];

export function ScenesPanel() {
  const tx = useUiText();
  const doc = useDocStore((state) => state.doc);
  const selectedScene = useDocStore((state) => state.selectedScene);
  const selectScene = useDocStore((state) => state.selectScene);
  const updateScene = useDocStore((state) => state.updateScene);
  const deleteScene = useDocStore((state) => state.deleteScene);
  const moveSceneTo = useDocStore((state) => state.moveSceneTo);
  const [dragScene, setDragScene] = useState<string | null>(null);
  const [overScene, setOverScene] = useState<string | null>(null);
  const [dragStep, setDragStep] = useState<number | null>(null);
  const [overStep, setOverStep] = useState<number | null>(null);
  if (!doc || doc.mode !== 'canvas') return null;

  const scenes = doc.scenes ?? [];
  const scene = scenes.find((item) => item.id === selectedScene) ?? null;
  const elements = scene ? sceneElements(doc, scene) : [];
  const steps = scene ? sceneSteps(doc, scene) : [];

  const addScene = () =>
    window.dispatchEvent(new CustomEvent('yuga:add-scene'));

  const present = (id?: string) =>
    window.dispatchEvent(new CustomEvent('yuga:present-scene', { detail: { id } }));

  const setSequence = (order: string[][]) => {
    if (!scene) return;
    updateScene(scene.id, { sequence: order }, true);
  };

  const moveStepTo = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= steps.length) return;
    const next = steps.map((group) => [...group]);
    const [moved] = next.splice(from, 1);
    next.splice(Math.min(to, next.length), 0, moved);
    setSequence(next);
  };

  const mergeStep = (index: number) => {
    if (index >= steps.length - 1) return;
    const next = steps.map((group) => [...group]);
    next[index] = [...next[index], ...next[index + 1]];
    next.splice(index + 1, 1);
    setSequence(next);
  };

  return (
    <div className="insp-sec scenes-panel">
      <div className="insp-sec-title">
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <Clapperboard size={11} /> {tx('Szenen')}
        </span>
        <span>{scenes.length}</span>
      </div>

      <div className="scene-actions">
        <button className="btn sm" style={{ flex: 1 }} onClick={addScene} title={tx('Neue Szene aus der aktuellen Ansicht')}>
          <Plus size={12} /> {tx('Aus Ansicht')}
        </button>
        <button
          className="btn sm"
          disabled={scenes.length === 0}
          onClick={() => present(scene?.id)}
          title={tx('Szenen präsentieren')}
        >
          <Play size={12} /> {tx('Präsentieren')}
        </button>
      </div>

      {scenes.length > 0 && (
        <div className="scene-list">
          <div className="scene-list-caption mono">{tx('PRÄSENTATIONSREIHENFOLGE')}</div>
          {scenes.map((item: CanvasScene, index) => (
            <div
              key={item.id}
              className={`scene-row ${item.id === selectedScene ? 'on' : ''} ${
                dragScene === item.id ? 'dragging' : ''
              } ${overScene === item.id ? 'drag-over' : ''}`}
              draggable
              onClick={() => selectScene(item.id)}
              onDragStart={(event) => {
                setDragScene(item.id);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', item.id);
              }}
              onDragOver={(event) => {
                if (!dragScene || dragScene === item.id) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                setOverScene(item.id);
              }}
              onDragLeave={() =>
                setOverScene((current) => (current === item.id ? null : current))
              }
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (dragScene && dragScene !== item.id) moveSceneTo(dragScene, index);
                setDragScene(null);
                setOverScene(null);
              }}
              onDragEnd={() => {
                setDragScene(null);
                setOverScene(null);
              }}
            >
              <span className="scene-index mono">{String(index + 1).padStart(2, '0')}</span>
              <span className="scene-name">{sceneTitle(doc, item, index)}</span>
              <span className={`scene-transition ${item.transition}`} title={tx(TRANSITIONS.find((t) => t.value === item.transition)?.label ?? '')} />
              <button
                className="scene-mini danger"
                title={tx('Szene löschen')}
                onClick={(event) => {
                  event.stopPropagation();
                  deleteScene(item.id);
                }}
              >
                <Trash2 size={11} />
              </button>
            </div>
          ))}
        </div>
      )}

      {scene && (
        <div className="scene-detail">
          <div className="insp-field">
            <span>{tx('Hintergrund')}</span>
            <div className="scene-color">
              <input
                type="color"
                className="color-input"
                value={/^#[0-9a-f]{6}$/i.test(scene.background) ? scene.background : '#101014'}
                onChange={(event) =>
                  updateScene(scene.id, { background: event.target.value }, true)
                }
              />
              <input
                className="field mono"
                value={scene.background}
                onChange={(event) =>
                  updateScene(scene.id, { background: event.target.value }, true)
                }
              />
            </div>
          </div>
          <div className="insp-field">
            <span>{tx('Übergang')}</span>
            <select
              className="field"
              value={scene.transition}
              onChange={(event) =>
                updateScene(
                  scene.id,
                  { transition: event.target.value as SceneTransition },
                  true,
                )
              }
            >
              {TRANSITIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {tx(item.label)}
                </option>
              ))}
            </select>
          </div>

          <div className="insp-sec-title" style={{ marginTop: 8 }}>
            <span>{tx('Sequenz in dieser Szene')}</span>
            <span>{steps.length}</span>
          </div>
          {steps.length > 0 ? (
            <div className="scene-steps">
              {steps.map((group, index) => (
                <div
                  className={`scene-step ${dragStep === index ? 'dragging' : ''} ${
                    overStep === index ? 'drag-over' : ''
                  }`}
                  key={index}
                  draggable
                  onDragStart={(event) => {
                    setDragStep(index);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', String(index));
                  }}
                  onDragOver={(event) => {
                    if (dragStep === null || dragStep === index) return;
                    event.preventDefault();
                    event.dataTransfer.dropEffect = 'move';
                    setOverStep(index);
                  }}
                  onDragLeave={() =>
                    setOverStep((current) => (current === index ? null : current))
                  }
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragStep !== null && dragStep !== index) moveStepTo(dragStep, index);
                    setDragStep(null);
                    setOverStep(null);
                  }}
                  onDragEnd={() => {
                    setDragStep(null);
                    setOverStep(null);
                  }}
                >
                  <span className="scene-step-no mono">{index + 1}</span>
                  <span className="scene-name">
                    {group
                      .map((id) => {
                        const el = elements.find((item) => item.id === id);
                        return el ? sceneName(el) : '';
                      })
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  {group.length > 1 && (
                    <span className="scene-group-count mono">{group.length}</span>
                  )}
                  <button
                    className="scene-mini"
                    disabled={index === steps.length - 1}
                    title={tx('Mit dem nächsten Schritt zusammenfassen')}
                    onClick={() => mergeStep(index)}
                  >
                    <span className="scene-merge-glyph">↧</span>
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="insp-empty" style={{ padding: '4px 6px' }}>
              {tx('Alle Elemente sind sofort sichtbar.')}
            </p>
          )}
          <div className="scene-actions">
            <button
              className={`btn sm ${steps.length === 0 ? 'on' : ''}`}
              style={{ flex: 1 }}
              aria-pressed={steps.length === 0}
              onClick={() => setSequence([])}
              title={tx('Alle Elemente ohne Schritte einblenden')}
            >
              {tx('Alle sofort')}
            </button>
            <button
              className={`btn sm ${steps.length > 0 ? 'on' : ''}`}
              style={{ flex: 1 }}
              aria-pressed={steps.length > 0}
              disabled={
                steps.length === elements.length && steps.every((group) => group.length === 1)
              }
              onClick={() => setSequence(elements.map((el) => [el.id]))}
              title={tx('Alle Elemente nacheinander einblenden')}
            >
              {tx('Sequenz erzeugen')}
            </button>
          </div>
        </div>
      )}

      {scenes.length === 0 && (
        <p className="insp-empty" style={{ padding: '4px 6px' }}>
          {tx('Szenen sind 16:9-Rahmen über dem Canvas. „Aus Ansicht“ legt eine Szene exakt über den aktuellen Ausschnitt.')}
        </p>
      )}
    </div>
  );
}

#!/usr/bin/env python3
"""
Advanced Interval Timer — PyQt6
Features: Intervals, Wiederholungen, Sound-Alerts, Presets
"""

import sys
import math
import struct
import wave
import io
import os
import json
import tempfile
from pathlib import Path
from dataclasses import dataclass, field, asdict
from typing import List, Optional

from PyQt6.QtWidgets import (
    QApplication, QMainWindow, QWidget, QVBoxLayout, QHBoxLayout,
    QLabel, QPushButton, QSpinBox, QLineEdit, QScrollArea, QFrame,
    QSizePolicy, QMessageBox, QSlider, QComboBox, QDialog,
    QDialogButtonBox, QCheckBox, QGridLayout, QGroupBox,
    QToolButton, QStackedWidget, QSplitter, QAbstractSpinBox,
    QFileDialog
)
from PyQt6.QtCore import (
    Qt, QTimer, QPropertyAnimation, QEasingCurve, pyqtSignal,
    QRect, QSize, QPointF, QThread, pyqtSlot, QRectF
)
from PyQt6.QtGui import (
    QColor, QPainter, QPen, QBrush, QFont, QFontDatabase,
    QPainterPath, QLinearGradient, QRadialGradient, QConicalGradient,
    QPixmap, QIcon, QPalette, QFontMetrics
)


# ─────────────────────────────────────────────
#  Sound generation (pure Python, no deps)
# ─────────────────────────────────────────────

def _generate_sine(freq: float, duration_ms: int, volume: float = 0.6,
                   sample_rate: int = 44100) -> bytes:
    n = int(sample_rate * duration_ms / 1000)
    data = []
    for i in range(n):
        t = i / sample_rate
        fade = 1.0
        fade_samples = min(int(0.01 * sample_rate), n // 4)
        if i < fade_samples:
            fade = i / fade_samples
        elif i > n - fade_samples:
            fade = (n - i) / fade_samples
        v = int(32767 * volume * fade * math.sin(2 * math.pi * freq * t))
        data.append(struct.pack('<h', max(-32767, min(32767, v))))
    return b''.join(data)


def _generate_beep(freq: float, duration_ms: int, volume: float = 0.6,
                   sample_rate: int = 44100) -> bytes:
    """Tone with slight overtones for a more musical beep."""
    n = int(sample_rate * duration_ms / 1000)
    data = []
    for i in range(n):
        t = i / sample_rate
        fade = 1.0
        fade_samples = min(int(0.02 * sample_rate), n // 4)
        if i < fade_samples:
            fade = i / fade_samples
        elif i > n - fade_samples:
            fade = (n - i) / fade_samples
        v = (0.7 * math.sin(2 * math.pi * freq * t) +
             0.2 * math.sin(2 * math.pi * freq * 2 * t) +
             0.1 * math.sin(2 * math.pi * freq * 3 * t))
        data.append(struct.pack('<h', max(-32767, min(32767, int(32767 * volume * fade * v)))))
    return b''.join(data)


def make_wav(pcm: bytes, sample_rate: int = 44100) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm)
    return buf.getvalue()


SOUNDS = {
    "Hoher Ton":     make_wav(_generate_beep(880, 200)),
    "Mittlerer Ton": make_wav(_generate_beep(440, 200)),
    "Tiefer Ton":    make_wav(_generate_beep(220, 300)),
    "Doppel-Beep":   make_wav(_generate_beep(660, 120) + b'\x00' * (44100 // 10 * 2) + _generate_beep(880, 120)),
    "Aufsteigende Töne": make_wav(
        _generate_beep(330, 100) +
        _generate_beep(440, 100) +
        _generate_beep(550, 100) +
        _generate_beep(660, 150)
    ),
    "Alarm":         make_wav(b''.join(_generate_sine(880 if i % 2 == 0 else 660, 80) for i in range(6))),
    "Kein Sound":    b'',
}


def play_sound(wav_data: bytes, volume: float = 1.0):
    """Play WAV data via system player (cross-platform)."""
    if not wav_data:
        return
    try:
        import subprocess, tempfile, os
        with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
            f.write(wav_data)
            tmp = f.name
        if sys.platform == 'darwin':
            subprocess.Popen(['afplay', tmp], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        elif sys.platform == 'win32':
            import winsound
            winsound.PlaySound(tmp, winsound.SND_FILENAME | winsound.SND_ASYNC)
        else:
            # Try multiple players
            for player in ['aplay', 'paplay', 'ffplay']:
                try:
                    subprocess.Popen([player, tmp], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    break
                except FileNotFoundError:
                    continue
    except Exception:
        pass


# ─────────────────────────────────────────────
#  Data model
# ─────────────────────────────────────────────

@dataclass
class Interval:
    name: str = "Intervall"
    duration_s: int = 30
    color: str = "#4ade80"
    sound: str = "Hoher Ton"
    enabled: bool = True


@dataclass
class TimerPreset:
    name: str = "Mein Timer"
    repetitions: int = 1
    rest_s: int = 10
    rest_sound: str = "Mittlerer Ton"
    finish_sound: str = "Aufsteigende Töne"
    intervals: List[Interval] = field(default_factory=list)


PRESETS_FILE = Path.home() / ".interval_timer_presets.json"

BUILTIN_PRESETS = [
    TimerPreset(
        name="Pomodoro",
        repetitions=8,
        rest_s=5 * 60,
        rest_sound="Alarm",
        finish_sound="Aufsteigende Töne",
        intervals=[
            Interval("Fokus", 25 * 60, "#f59e0b", "Kein Sound"),
        ]
    ),
    TimerPreset(
        name="SH20",
        repetitions=39,
        rest_s=20,
        rest_sound="Alarm",
        finish_sound="Aufsteigende Töne",
        intervals=[
            Interval("Los!", 40, "#ec4899", "Kein Sound"),
        ]
    ),
]

INTERVAL_COLORS = [
    "#ef4444", "#f97316", "#eab308", "#22c55e",
    "#3b82f6", "#8b5cf6", "#ec4899", "#14b8a6",
    "#f43f5e", "#a3e635",
]


# ─────────────────────────────────────────────
#  Circular progress widget
# ─────────────────────────────────────────────

class CircularTimer(QWidget):
    def __init__(self, parent=None):
        super().__init__(parent)
        self.setMinimumSize(260, 260)
        self.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Expanding)
        self._progress = 1.0        # 1.0 = full, 0.0 = empty
        self._color = QColor("#4ade80")
        self._time_text = "00:00"
        self._label_text = "Bereit"
        self._phase_text = ""
        self._pulse = 0.0
        self._pulse_dir = 1
        self._active = False

        self._pulse_timer = QTimer(self)
        self._pulse_timer.timeout.connect(self._tick_pulse)
        self._pulse_timer.start(30)

    def _tick_pulse(self):
        if self._active:
            self._pulse += 0.05 * self._pulse_dir
            if self._pulse > 1.0:
                self._pulse = 1.0
                self._pulse_dir = -1
            elif self._pulse < 0.0:
                self._pulse = 0.0
                self._pulse_dir = 1
        else:
            self._pulse = 0.0
        self.update()

    def set_state(self, progress: float, color: str, time_text: str,
                  label: str, phase: str, active: bool):
        self._progress = max(0.0, min(1.0, progress))
        self._color = QColor(color)
        self._time_text = time_text
        self._label_text = label
        self._phase_text = phase
        self._active = active
        self.update()

    def paintEvent(self, event):
        painter = QPainter(self)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        w, h = self.width(), self.height()
        cx, cy = w / 2, h / 2
        r = min(w, h) / 2 - 20

        # Background circle
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(QColor(30, 30, 40))
        painter.drawEllipse(QPointF(cx, cy), r + 10, r + 10)

        # Glow effect when active
        if self._active and self._pulse > 0:
            glow = QRadialGradient(cx, cy, r + 15)
            c = QColor(self._color)
            c.setAlphaF(0.15 * self._pulse)
            glow.setColorAt(0, c)
            glow.setColorAt(1, QColor(0, 0, 0, 0))
            painter.setBrush(glow)
            painter.drawEllipse(QPointF(cx, cy), r + 15, r + 15)

        # Track ring
        pen = QPen(QColor(50, 50, 65), 14, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap)
        painter.setPen(pen)
        painter.setBrush(Qt.BrushStyle.NoBrush)
        margin = 14
        rect = QRect(int(cx - r), int(cy - r), int(2 * r), int(2 * r))
        painter.drawEllipse(rect)

        # Progress arc
        if self._progress > 0:
            pen2 = QPen(self._color, 14, Qt.PenStyle.SolidLine, Qt.PenCapStyle.RoundCap)
            painter.setPen(pen2)
            span = int(self._progress * 360 * 16)
            painter.drawArc(rect, 90 * 16, -span)

        # Dot at tip
        if self._progress > 0.01:
            angle_deg = 90 - self._progress * 360
            angle_rad = math.radians(angle_deg)
            dot_x = cx + r * math.cos(angle_rad)
            dot_y = cy - r * math.sin(angle_rad)
            painter.setPen(Qt.PenStyle.NoPen)
            c2 = QColor(self._color)
            c2.setAlphaF(0.4)
            painter.setBrush(c2)
            painter.drawEllipse(QPointF(dot_x, dot_y), 9, 9)
            painter.setBrush(self._color)
            painter.drawEllipse(QPointF(dot_x, dot_y), 5, 5)

        # TIME
        time_font = QFont("Inter", int(r * 0.38), QFont.Weight.Bold)
        painter.setFont(time_font)
        time_metrics = QFontMetrics(time_font)

        time_h = time_metrics.height()

        # LABEL
        label_font = QFont("Inter", int(r * 0.13))
        label_metrics = QFontMetrics(label_font)
        label_h = label_metrics.height()

        # PHASE
        phase_font = QFont("Inter", int(r * 0.115), QFont.Weight.Bold)
        phase_metrics = QFontMetrics(phase_font)
        phase_h = phase_metrics.height()

        spacing1 = int(r * 0.03)
        spacing2 = int(r * 0.025)

        total_h = time_h + spacing1 + label_h + spacing2 + phase_h

        start_y = cy - total_h / 2

        # --- TIME ---
        painter.setPen(QColor(240, 240, 255))
        painter.setFont(time_font)

        painter.drawText(
            QRectF(cx - r, start_y, 2 * r, time_h),
            Qt.AlignmentFlag.AlignCenter,
            self._time_text
        )

        # --- LABEL ---
        label_y = start_y + time_h + spacing1

        painter.setPen(QColor(160, 160, 190))
        painter.setFont(label_font)

        painter.drawText(
            QRectF(cx - r, label_y, 2 * r, label_h),
            Qt.AlignmentFlag.AlignCenter,
            self._label_text
        )

        # --- PHASE ---
        phase_y = label_y + label_h + spacing2

        painter.setPen(QColor(self._color))
        painter.setFont(phase_font)

        painter.drawText(
            QRectF(cx - r, phase_y, 2 * r, phase_h),
            Qt.AlignmentFlag.AlignCenter,
            self._phase_text
        )

        painter.end()


# ─────────────────────────────────────────────
#  Interval row editor
# ─────────────────────────────────────────────

class IntervalEditor(QFrame):
    removed = pyqtSignal(object)
    changed = pyqtSignal()

    def __init__(self, interval: Interval, parent=None):
        super().__init__(parent)
        self.interval = interval
        self._build()

    def _build(self):
        self.setObjectName("IntervalEditor")
        layout = QHBoxLayout(self)
        layout.setContentsMargins(10, 8, 10, 8)
        layout.setSpacing(8)

        # Color button
        self.color_btn = QToolButton()
        self.color_btn.setFixedSize(28, 28)
        self._update_color_btn()
        self.color_btn.clicked.connect(self._pick_color)
        layout.addWidget(self.color_btn)

        # Name
        self.name_edit = QLineEdit(self.interval.name)
        self.name_edit.setPlaceholderText("Name")
        self.name_edit.setMinimumWidth(100)
        self.name_edit.textChanged.connect(self._on_change)
        layout.addWidget(self.name_edit, 2)

        # Min spin
        lbl_m = QLabel("Min")
        lbl_m.setStyleSheet("color:#888; font-size:11px;")
        layout.addWidget(lbl_m)
        self.min_spin = QSpinBox()
        self.min_spin.setRange(0, 99)
        self.min_spin.setValue(self.interval.duration_s // 60)
        self.min_spin.setFixedWidth(55)
        self.min_spin.valueChanged.connect(self._on_change)
        layout.addWidget(self.min_spin)

        # Sec spin
        lbl_s = QLabel("Sek")
        lbl_s.setStyleSheet("color:#888; font-size:11px;")
        layout.addWidget(lbl_s)
        self.sec_spin = QSpinBox()
        self.sec_spin.setRange(0, 59)
        self.sec_spin.setValue(self.interval.duration_s % 60)
        self.sec_spin.setFixedWidth(55)
        self.sec_spin.valueChanged.connect(self._on_change)
        layout.addWidget(self.sec_spin)

        # Sound
        self.sound_combo = QComboBox()
        for s in SOUNDS:
            self.sound_combo.addItem(s)
        idx = self.sound_combo.findText(self.interval.sound)
        if idx >= 0:
            self.sound_combo.setCurrentIndex(idx)
        self.sound_combo.currentTextChanged.connect(self._on_change)
        layout.addWidget(self.sound_combo, 2)

        # Enabled
        self.enabled_cb = QCheckBox()
        self.enabled_cb.setChecked(self.interval.enabled)
        self.enabled_cb.setToolTip("Aktiv")
        self.enabled_cb.stateChanged.connect(self._on_change)
        layout.addWidget(self.enabled_cb)

        # Remove
        rm_btn = QToolButton()
        rm_btn.setText("✕")
        rm_btn.setFixedSize(24, 24)
        rm_btn.setStyleSheet("color:#f87171; font-weight:bold; border:none;")
        rm_btn.clicked.connect(lambda: self.removed.emit(self))
        layout.addWidget(rm_btn)

    def _update_color_btn(self):
        c = self.interval.color
        self.color_btn.setStyleSheet(
            f"background:{c}; border-radius:6px; border:2px solid rgba(255,255,255,0.2);"
        )

    def _pick_color(self):
        from PyQt6.QtWidgets import QColorDialog
        c = QColorDialog.getColor(QColor(self.interval.color), self, "Farbe wählen")
        if c.isValid():
            self.interval.color = c.name()
            self._update_color_btn()
            self.changed.emit()

    def _on_change(self):
        self.interval.name = self.name_edit.text()
        self.interval.duration_s = self.min_spin.value() * 60 + self.sec_spin.value()
        self.interval.sound = self.sound_combo.currentText()
        self.interval.enabled = self.enabled_cb.isChecked()
        self.changed.emit()

    def get_interval(self) -> Interval:
        return self.interval


# ─────────────────────────────────────────────
#  Main Window
# ─────────────────────────────────────────────

class MainWindow(QMainWindow):
    def __init__(self):
        super().__init__()
        self.setWindowTitle("Interval Timer Pro")
        #self.setMinimumSize(920, 680)
        self._apply_theme()

        self.preset = TimerPreset(
            name="Mein Timer",
            repetitions=3,
            rest_s=15,
            rest_sound="Mittlerer Ton",
            finish_sound="Aufsteigende Töne",
            intervals=[
                Interval("Aufwärmen", 60, "#f97316", "Hoher Ton"),
                Interval("Übung", 30, "#ef4444", "Alarm"),
                Interval("Erholung", 15, "#3b82f6", "Tiefer Ton"),
            ]
        )

        # Timer state
        self._timer = QTimer(self)
        self._timer.setInterval(100)
        self._timer.timeout.connect(self._tick)
        self._elapsed_ms = 0
        self._phase_elapsed_ms = 0
        self._current_rep = 0
        self._current_interval = 0
        self._in_rest = False
        self._running = False
        self._paused = False
        self._total_s = 0
        self._done_s = 0
        self._volume = 0.7

        self._build_ui()
        self._refresh_interval_list()
        self._reset_display()

    def _apply_theme(self):
        self.setStyleSheet("""
        QMainWindow, QWidget { background: #0f0f1a; color: #e2e2f0; }
        QLabel { color: #e2e2f0; font-family: "Inter";}
        
        QPushButton {
            background: #1e1e2e;
            border: 1px solid #3d3d5c;
            border-radius: 8px;
            color: #e2e2f0;
            padding: 8px 18px;
            font-size: 13px;
            font-family: "Inter";
        }
        QPushButton:hover { background: #2a2a40; border-color: #5d5d8c; }
        QPushButton:pressed { background: #151525; }
        QPushButton:disabled { color: #555570; }
        
        QPushButton#start_btn {
            background: qlineargradient(x1:0,y1:0,x2:0,y2:1,
                stop:0 #22c55e, stop:1 #16a34a);
            border: none; color: white; font-weight: bold;
            font-size: 15px; padding: 12px 32px; border-radius: 10px;
        }
        QPushButton#start_btn:hover { background: #16a34a; }
        QPushButton#start_btn:pressed { background: #15803d; }
        
        QPushButton#stop_btn {
            background: qlineargradient(x1:0,y1:0,x2:0,y2:1,
                stop:0 #ef4444, stop:1 #dc2626);
            border: none; color: white; font-weight: bold;
            font-size: 15px; padding: 12px 32px; border-radius: 10px;
        }
        QPushButton#stop_btn:hover { background: #dc2626; }
        
        QPushButton#pause_btn {
            background: qlineargradient(x1:0,y1:0,x2:0,y2:1,
                stop:0 #f59e0b, stop:1 #d97706);
            border: none; color: white; font-weight: bold;
            font-size: 15px; padding: 12px 32px; border-radius: 10px;
        }
        
        QPushButton#skip_btn {
            background: #1e1e2e; border: 1px solid #3d3d5c;
            border-radius: 8px; color: #a0a0c0;
            font-size: 13px; padding: 8px 16px;
        }
        QPushButton#skip_btn:hover { color: #e2e2f0; border-color: #6d6d9c; }
        
        QPushButton#add_btn {
            background: #1a1a2e; border: 1px dashed #4d4d7c;
            border-radius: 8px; color: #8080b0;
        }
        QPushButton#add_btn:hover { border-color: #8080b0; color: #b0b0e0; font-family: "Inter"; }
        
        QSpinBox, QLineEdit, QComboBox {
            background: #1a1a2e;
            border: 1px solid #2d2d4d;
            border-radius: 6px;
            color: #e2e2f0;
            padding: 4px 8px;
            font-size: 13px;
            font-family: "Inter";
        }
        QSpinBox:focus, QLineEdit:focus, QComboBox:focus {
            border-color: #6d6dbc;
        }
        QComboBox::drop-down { border: none; }
        QComboBox QAbstractItemView {
            background: #1a1a2e; border: 1px solid #3d3d5c;
            color: #e2e2f0; selection-background-color: #2d2d5d;
        }
        
        QScrollArea { border: none; background: transparent; }
        QScrollBar:vertical {
            background: #0f0f1a; width: 6px; border-radius: 3px;
        }
        QScrollBar::handle:vertical {
            background: #3d3d5c; border-radius: 3px; min-height: 20px;
        }
        
        QFrame#IntervalEditor {
            background: #15152a;
            border: 1px solid #2a2a45;
            border-radius: 10px;
        }
        QFrame#IntervalEditor:hover { border-color: #3a3a60; }
        
        QGroupBox {
            border: 1px solid #2a2a45;
            border-radius: 10px;
            margin-top: 12px;
            padding-top: 8px;
            color: #a0a0c0;
            font-size: 12px;
            font-family: "Inter";
        }
        QGroupBox::title {
            subcontrol-origin: margin;
            left: 12px;
            padding: 0 6px;
        }
        
        QSlider::groove:horizontal {
            height: 4px; background: #2d2d4d; border-radius: 2px;
        }
        QSlider::handle:horizontal {
            background: #6d6dbc; width: 14px; height: 14px;
            border-radius: 7px; margin: -5px 0;
        }
        QSlider::sub-page:horizontal {
            background: #6d6dbc; border-radius: 2px;
        }
        
        QCheckBox::indicator {
            width: 16px; height: 16px;
            border: 1px solid #3d3d5c; border-radius: 4px;
            background: #1a1a2e;
        }
        QCheckBox::indicator:checked {
            background: #22c55e; border-color: #22c55e;
        }
        """)

    def _build_ui(self):
        central = QWidget()
        self.setCentralWidget(central)
        root = QHBoxLayout(central)
        root.setContentsMargins(20, 20, 20, 20)
        root.setSpacing(20)

        # ── Left panel ──────────────────────────
        left = QWidget()
        #left.setMaximumWidth(420)
        #left.setMinimumWidth(360)
        lv = QVBoxLayout(left)
        lv.setContentsMargins(0, 0, 0, 0)
        lv.setSpacing(14)

        # Preset selector
        preset_row = QHBoxLayout()
        preset_lbl = QLabel("Preset:")
        preset_lbl.setStyleSheet("color:#888; font-size:12px;")
        preset_row.addWidget(preset_lbl)
        self.preset_combo = QComboBox()
        for p in BUILTIN_PRESETS:
            self.preset_combo.addItem(p.name)
        self.preset_combo.addItem("— Eigenes —")
        self.preset_combo.setCurrentIndex(self.preset_combo.count() - 1)
        self.preset_combo.currentIndexChanged.connect(self._load_preset)
        preset_row.addWidget(self.preset_combo, 1)
        lv.addLayout(preset_row)

        # Preset name
        name_row = QHBoxLayout()
        name_lbl = QLabel("Name:")
        name_lbl.setStyleSheet("color:#888;font-size:12px;")
        name_row.addWidget(name_lbl)
        self.name_edit = QLineEdit(self.preset.name)
        self.name_edit.textChanged.connect(lambda t: setattr(self.preset, 'name', t))
        name_row.addWidget(self.name_edit, 1)
        lv.addLayout(name_row)

        # Repetitions + Rest
        rep_grp = QGroupBox("Wiederholungen / Pause")
        rep_layout = QGridLayout(rep_grp)
        rep_layout.setColumnStretch(1, 1)

        rep_layout.addWidget(QLabel("Wiederholungen:"), 0, 0)
        self.rep_spin = QSpinBox()
        self.rep_spin.setRange(1, 99)
        self.rep_spin.setValue(self.preset.repetitions)
        self.rep_spin.valueChanged.connect(lambda v: setattr(self.preset, 'repetitions', v))
        rep_layout.addWidget(self.rep_spin, 0, 1)

        rep_layout.addWidget(QLabel("Pause zw. Runden (sek):"), 1, 0)
        rest_row = QHBoxLayout()
        self.rest_min_spin = QSpinBox()
        self.rest_min_spin.setRange(0, 99)
        self.rest_min_spin.setValue(self.preset.rest_s // 60)
        self.rest_min_spin.setSuffix(" min")
        self.rest_sec_spin = QSpinBox()
        self.rest_sec_spin.setRange(0, 59)
        self.rest_sec_spin.setValue(self.preset.rest_s % 60)
        self.rest_sec_spin.setSuffix(" sek")
        for sp in [self.rest_min_spin, self.rest_sec_spin]:
            sp.valueChanged.connect(self._on_rest_change)
            rest_row.addWidget(sp)
        rep_layout.addLayout(rest_row, 1, 1)

        rep_layout.addWidget(QLabel("Pause Sound:"), 2, 0)
        self.rest_sound_combo = QComboBox()
        for s in SOUNDS:
            self.rest_sound_combo.addItem(s)
        idx = self.rest_sound_combo.findText(self.preset.rest_sound)
        if idx >= 0:
            self.rest_sound_combo.setCurrentIndex(idx)
        self.rest_sound_combo.currentTextChanged.connect(
            lambda t: setattr(self.preset, 'rest_sound', t))
        rep_layout.addWidget(self.rest_sound_combo, 2, 1)

        rep_layout.addWidget(QLabel("Fertig Sound:"), 3, 0)
        self.finish_sound_combo = QComboBox()
        for s in SOUNDS:
            self.finish_sound_combo.addItem(s)
        idx2 = self.finish_sound_combo.findText(self.preset.finish_sound)
        if idx2 >= 0:
            self.finish_sound_combo.setCurrentIndex(idx2)
        self.finish_sound_combo.currentTextChanged.connect(
            lambda t: setattr(self.preset, 'finish_sound', t))
        rep_layout.addWidget(self.finish_sound_combo, 3, 1)

        lv.addWidget(rep_grp)

        # Volume
        vol_row = QHBoxLayout()
        vol_lbl = QLabel("🔊")
        vol_row.addWidget(vol_lbl)
        self.vol_slider = QSlider(Qt.Orientation.Horizontal)
        self.vol_slider.setRange(0, 100)
        self.vol_slider.setValue(int(self._volume * 100))
        self.vol_slider.valueChanged.connect(lambda v: setattr(self, '_volume', v / 100))
        vol_row.addWidget(self.vol_slider, 1)
        self.vol_pct = QLabel(f"{int(self._volume*100)}%")
        self.vol_pct.setStyleSheet("color:#888; min-width:35px;")
        self.vol_slider.valueChanged.connect(lambda v: self.vol_pct.setText(f"{v}%"))
        vol_row.addWidget(self.vol_pct)
        lv.addLayout(vol_row)

        # Interval list
        int_header = QHBoxLayout()
        int_lbl = QLabel("Intervalle")
        int_lbl.setStyleSheet("font-size:14px; font-weight:bold; color:#c0c0e0;")
        int_header.addWidget(int_lbl)
        int_header.addStretch()
        lv.addLayout(int_header)

        self.scroll_area = QScrollArea()
        self.scroll_area.setWidgetResizable(True)
        self.scroll_area.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.intervals_container = QWidget()
        self.intervals_layout = QVBoxLayout(self.intervals_container)
        self.intervals_layout.setContentsMargins(0, 0, 4, 0)
        self.intervals_layout.setSpacing(6)
        self.intervals_layout.addStretch()
        self.scroll_area.setWidget(self.intervals_container)
        lv.addWidget(self.scroll_area, 1)

        # Add interval button
        add_btn = QPushButton("+ Intervall hinzufügen")
        add_btn.setObjectName("add_btn")
        add_btn.setFixedHeight(36)
        add_btn.clicked.connect(self._add_interval)
        lv.addWidget(add_btn)

        root.addWidget(left)

        # ── Right panel ──────────────────────────
        right = QWidget()
        rv = QVBoxLayout(right)
        rv.setContentsMargins(0, 0, 0, 0)
        rv.setSpacing(20)
        rv.setAlignment(Qt.AlignmentFlag.AlignTop | Qt.AlignmentFlag.AlignHCenter)

        # Timer title
        self.title_lbl = QLabel(self.preset.name)
        self.title_lbl.setStyleSheet("font-size:22px; font-weight:bold; color:#c8c8ff;")
        self.title_lbl.setAlignment(Qt.AlignmentFlag.AlignCenter)
        rv.addWidget(self.title_lbl)

        # Circular timer
        self.circ = CircularTimer()
        rv.addWidget(self.circ, 0, Qt.AlignmentFlag.AlignHCenter)

        # Progress info
        self.rep_label = QLabel("Runde 0 / 0")
        self.rep_label.setStyleSheet("color:#8080b0; font-size:13px;")
        self.rep_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        rv.addWidget(self.rep_label)

        self.total_label = QLabel("Gesamt: 00:00")
        self.total_label.setStyleSheet("color:#5050a0; font-size:12px;")
        self.total_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        rv.addWidget(self.total_label)

        # Interval progress bar strip
        self.strip_container = QWidget()
        self.strip_container.setFixedHeight(28)
        self.strip_layout = QHBoxLayout(self.strip_container)
        self.strip_layout.setContentsMargins(0, 0, 0, 0)
        self.strip_layout.setSpacing(3)
        rv.addWidget(self.strip_container)

        # Buttons
        btn_row = QHBoxLayout()
        btn_row.setSpacing(10)

        self.start_btn = QPushButton("▶  Start")
        self.start_btn.setObjectName("start_btn")
        self.start_btn.setFixedHeight(48)
        self.start_btn.clicked.connect(self._on_start)
        btn_row.addWidget(self.start_btn)

        self.pause_btn = QPushButton("⏸  Pause")
        self.pause_btn.setObjectName("pause_btn")
        self.pause_btn.setFixedHeight(48)
        self.pause_btn.clicked.connect(self._on_pause)
        self.pause_btn.setVisible(False)
        btn_row.addWidget(self.pause_btn)

        self.stop_btn = QPushButton("■  Stop")
        self.stop_btn.setObjectName("stop_btn")
        self.stop_btn.setFixedHeight(48)
        self.stop_btn.clicked.connect(self._on_stop)
        self.stop_btn.setEnabled(False)
        btn_row.addWidget(self.stop_btn)

        rv.addLayout(btn_row)

        skip_row = QHBoxLayout()
        self.skip_btn = QPushButton("⏭  Intervall überspringen")
        self.skip_btn.setObjectName("skip_btn")
        self.skip_btn.clicked.connect(self._skip_interval)
        self.skip_btn.setEnabled(False)
        skip_row.addWidget(self.skip_btn)
        rv.addLayout(skip_row)

        rv.addStretch()

        root.addWidget(right, 1)

    # ── Interval list management ─────────────────

    def _refresh_interval_list(self):
        # Clear existing editors (keep stretch at end)
        while self.intervals_layout.count() > 1:
            item = self.intervals_layout.takeAt(0)
            if item.widget():
                item.widget().deleteLater()

        for iv in self.preset.intervals:
            ed = IntervalEditor(iv)
            ed.removed.connect(self._remove_interval_editor)
            ed.changed.connect(self._on_preset_changed)
            self.intervals_layout.insertWidget(self.intervals_layout.count() - 1, ed)

        self._rebuild_strip()

    def _add_interval(self):
        color_idx = len(self.preset.intervals) % len(INTERVAL_COLORS)
        iv = Interval(f"Intervall {len(self.preset.intervals)+1}",
                      30, INTERVAL_COLORS[color_idx])
        self.preset.intervals.append(iv)
        ed = IntervalEditor(iv)
        ed.removed.connect(self._remove_interval_editor)
        ed.changed.connect(self._on_preset_changed)
        self.intervals_layout.insertWidget(self.intervals_layout.count() - 1, ed)
        self._rebuild_strip()

    def _remove_interval_editor(self, editor: IntervalEditor):
        iv = editor.interval
        if iv in self.preset.intervals:
            self.preset.intervals.remove(iv)
        editor.setParent(None)
        editor.deleteLater()
        self._rebuild_strip()

    def _on_preset_changed(self):
        self._rebuild_strip()

    def _on_rest_change(self):
        self.preset.rest_s = self.rest_min_spin.value() * 60 + self.rest_sec_spin.value()

    def _rebuild_strip(self):
        for i in reversed(range(self.strip_layout.count())):
            w = self.strip_layout.itemAt(i).widget()
            if w:
                w.setParent(None)

        active = [iv for iv in self.preset.intervals if iv.enabled]
        if not active:
            return

        total = sum(iv.duration_s for iv in active)
        if total == 0:
            return

        for i, iv in enumerate(active):
            ratio = max(iv.duration_s / total, 0.05)
            seg = QLabel()
            seg.setToolTip(f"{iv.name}: {_fmt(iv.duration_s)}")
            border = "border-radius:4px;" if len(active) == 1 else (
                "border-radius:4px 0 0 4px;" if i == 0 else
                "border-radius:0 4px 4px 0;" if i == len(active) - 1 else ""
            )
            seg.setStyleSheet(f"background:{iv.color}; {border}")
            seg.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Expanding)
            self.strip_layout.addWidget(seg, int(ratio * 100))

    # ── Preset loading ───────────────────────────

    def _load_preset(self, idx):
        if idx >= len(BUILTIN_PRESETS):
            return
        p = BUILTIN_PRESETS[idx]
        import copy
        self.preset = copy.deepcopy(p)
        self.name_edit.setText(self.preset.name)
        self.rep_spin.setValue(self.preset.repetitions)
        self.rest_min_spin.setValue(self.preset.rest_s // 60)
        self.rest_sec_spin.setValue(self.preset.rest_s % 60)
        idx_r = self.rest_sound_combo.findText(self.preset.rest_sound)
        if idx_r >= 0:
            self.rest_sound_combo.setCurrentIndex(idx_r)
        idx_f = self.finish_sound_combo.findText(self.preset.finish_sound)
        if idx_f >= 0:
            self.finish_sound_combo.setCurrentIndex(idx_f)
        self._refresh_interval_list()
        self._reset_display()

    # ── Timer logic ──────────────────────────────

    def _active_intervals(self) -> List[Interval]:
        return [iv for iv in self.preset.intervals if iv.enabled]

    def _current_phase_duration(self) -> int:
        if self._in_rest:
            return self.preset.rest_s
        ivs = self._active_intervals()
        if not ivs or self._current_interval >= len(ivs):
            return 0
        return ivs[self._current_interval].duration_s

    def _current_color(self) -> str:
        if self._in_rest:
            return "#3b82f6"
        ivs = self._active_intervals()
        if not ivs or self._current_interval >= len(ivs):
            return "#6d6d9c"
        return ivs[self._current_interval].color

    def _current_name(self) -> str:
        if self._in_rest:
            return "Pause"
        ivs = self._active_intervals()
        if not ivs or self._current_interval >= len(ivs):
            return ""
        return ivs[self._current_interval].name

    def _on_start(self):
        if not self._active_intervals():
            QMessageBox.warning(self, "Keine Intervalle",
                                "Bitte mindestens ein Intervall aktivieren.")
            return

        self._current_rep = 0
        self._current_interval = 0
        self._in_rest = False
        self._phase_elapsed_ms = 0
        self._elapsed_ms = 0
        self._running = True
        self._paused = False

        # Compute total
        ivs = self._active_intervals()
        per_round = sum(iv.duration_s for iv in ivs)
        rest = self.preset.rest_s if self.preset.repetitions > 1 else 0
        self._total_s = per_round * self.preset.repetitions + rest * (self.preset.repetitions - 1)
        self._done_s = 0

        self.start_btn.setVisible(False)
        self.pause_btn.setVisible(True)
        self.stop_btn.setEnabled(True)
        self.skip_btn.setEnabled(True)
        self.title_lbl.setText(self.preset.name)

        self._timer.start()
        self._update_display()

    def _on_pause(self):
        if self._paused:
            self._paused = False
            self._timer.start()
            self.pause_btn.setText("⏸  Pause")
        else:
            self._paused = True
            self._timer.stop()
            self.pause_btn.setText("▶  Weiter")

    def _on_stop(self):
        self._timer.stop()
        self._running = False
        self._paused = False
        self.start_btn.setVisible(True)
        self.pause_btn.setVisible(False)
        self.pause_btn.setText("⏸  Pause")
        self.stop_btn.setEnabled(False)
        self.skip_btn.setEnabled(False)
        self._reset_display()

    def _skip_interval(self):
        if not self._running:
            return
        self._advance_phase(force=True)

    def _tick(self):
        self._phase_elapsed_ms += 100
        self._elapsed_ms += 100
        phase_dur_ms = self._current_phase_duration() * 1000

        if self._phase_elapsed_ms >= phase_dur_ms:
            self._advance_phase()
        else:
            self._update_display()

    def _advance_phase(self, force=False):
        """Move to the next interval/rest/round."""
        ivs = self._active_intervals()
        n_ivs = len(ivs)

        if not force:
            # Play end-of-interval sound
            if self._in_rest:
                play_sound(SOUNDS.get(self.preset.rest_sound, b''), self._volume)
            else:
                iv_sound = ivs[self._current_interval].sound if self._current_interval < n_ivs else "Kein Sound"
                play_sound(SOUNDS.get(iv_sound, b''), self._volume)

        # Account done seconds
        if not force:
            if self._in_rest:
                self._done_s += self.preset.rest_s
            else:
                self._done_s += ivs[self._current_interval].duration_s if self._current_interval < n_ivs else 0

        self._phase_elapsed_ms = 0

        if self._in_rest:
            # After rest → next round
            self._in_rest = False
            self._current_rep += 1
            self._current_interval = 0
        else:
            self._current_interval += 1
            if self._current_interval >= n_ivs:
                # End of round
                self._current_interval = 0
                if self._current_rep + 1 >= self.preset.repetitions:
                    # All done
                    self._done_s = self._total_s
                    self._update_display()
                    self._finish()
                    return
                elif self.preset.rest_s > 0:
                    self._in_rest = True
                    self._current_rep += 1
                else:
                    self._current_rep += 1

        self._update_display()

    def _finish(self):
        self._timer.stop()
        self._running = False
        play_sound(SOUNDS.get(self.preset.finish_sound, b''), self._volume)
        self.circ.set_state(1.0, "#22c55e", "✓", "Fertig!", "", False)
        self.rep_label.setText(f"Abgeschlossen! 🎉")
        self.start_btn.setVisible(True)
        self.pause_btn.setVisible(False)
        self.pause_btn.setText("⏸  Pause")
        self.stop_btn.setEnabled(False)
        self.skip_btn.setEnabled(False)

    def _update_display(self):
        if not self._running:
            return
        phase_dur = self._current_phase_duration()
        phase_elapsed_s = self._phase_elapsed_ms / 1000
        remaining_s = max(0, phase_dur - phase_elapsed_s)
        progress = remaining_s / phase_dur if phase_dur > 0 else 0.0

        color = self._current_color()
        name = self._current_name()
        phase_label = "Pause" if self._in_rest else f"Runde {self._current_rep + 1}"
        time_text = _fmt(int(math.ceil(remaining_s)))

        self.circ.set_state(progress, color, time_text, name, phase_label, True)

        reps = self.preset.repetitions
        self.rep_label.setText(f"Runde {self._current_rep + 1} / {reps}")

        total_remaining = max(0, self._total_s - self._done_s - phase_elapsed_s)
        self.total_label.setText(f"Gesamt noch: {_fmt(int(total_remaining))}")

    def _reset_display(self):
        ivs = self._active_intervals()
        per_round = sum(iv.duration_s for iv in ivs) if ivs else 0
        rest = self.preset.rest_s if self.preset.repetitions > 1 else 0
        total = per_round * self.preset.repetitions + rest * max(0, self.preset.repetitions - 1)
        self.circ.set_state(1.0, "#6d6d9c", _fmt(per_round) if per_round else "--:--",
                            "Bereit", "", False)
        self.rep_label.setText(f"Runde 0 / {self.preset.repetitions}")
        self.total_label.setText(f"Gesamt: {_fmt(total)}")


def _fmt(seconds: int) -> str:
    s = max(0, seconds)
    return f"{s // 60:02d}:{s % 60:02d}"


# ─────────────────────────────────────────────
#  Entry point
# ─────────────────────────────────────────────

def main():
    app = QApplication(sys.argv)
    app.setApplicationName("Interval Timer Pro")
    app.setStyle("Fusion")

    win = MainWindow()
    win.show()
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
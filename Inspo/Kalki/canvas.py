from PyQt6.QtWidgets import QFrame, QApplication
from PyQt6.QtGui import (
    QPixmap, QFont, QColor, QPainterPath, QPen, QWheelEvent, QLinearGradient, QTabletEvent, 
    QMouseEvent, QPaintEvent, QPainter, QTransform, QImage, QPolygon, QPainter, QImage
)
from PyQt6.QtCore import QSize, Qt, pyqtSignal, QPoint, QLineF, QRectF, QPointF, QRect, QEvent, QSizeF
from PIL import Image, ImageFilter
from config import *
from canvas_resize_dialog import CanvasResizeDialog

class Canvas(QFrame):
    brush_active_changed = pyqtSignal(bool)
    eyedropper_mode_changed = pyqtSignal(bool)
    pen_color_changed = pyqtSignal(QColor)
    pen_style_changed = pyqtSignal()
    def __init__(self, width, height):
        super().__init__()
        self.image = QPixmap(width, height)
        self.image.fill(CANVCOLOR)
        self.drawing = False
        self.brush_size = PENWIDTH
        self.brush_color = PENCOLOR2
        self.last_point = QPoint()
        
        # Initialize scale and pan
        self.scale_factor = 1.0
        self.pan_offset = QPoint(0, 0)
        self.min_scale = 0.1
        self.max_scale = 5.0
        
        # Shape preview variables
        self.shape_preview_mode = False
        self.shape_preview_start = None
        self.shape_preview_end = None
        self.shape_preview_points = []
        
        # Tool modes
        self.tool_mode = "brush"
        self.shape_mode = None
        self.text_mode = False
        self.selection_mode = None
        self.move_mode = False
        
        # Selection variables
        self.selection_active = False
        self.selection_start = None
        self.selection_rect = None
        self.selection_path = None
        
        # Move variables
        self.move_rect = None
        self.move_offset = QPoint(0, 0)
        self.moving = False
        self.move_start = None
        
        # Text variables
        self.text_font_family = FONT
        self.text_font_size = TEXTSIZE
        self.text_bold = False
        self.text_italic = False
        self.text_content = ""
        
        # Initialize history BEFORE calling save_state()
        self.history = []
        self.history_index = -1
        self.max_undo_steps = 50
        
        # Undo/Redo - moved after history initialization
        self.undo_stack = []
        self.redo_stack = []
        
        # Save initial state - now this can work
        self.save_state()
        self.setFocusPolicy(Qt.FocusPolicy.StrongFocus)
        self.drawing = False
        self.last_point = QPoint()
        self.current_tool = "draw"
        self.selection_start = None
        self.selecting = False
        self.selection_finished = False
        self.blur_radius = 5

        self.pan_active = False
        self.pan_offset = QPoint(0, 0)
        self.pan_start = QPoint()

        self.zoom_level = 1.0
        self.min_zoom = 0.1
        self.max_zoom = 50.0

        self.pen_color = QColor(PENCOLOR)
        self.pen_width = PENWIDTH
        self.pen_cap = PENCAP
        self.pen_join = PENJOIN
        self.pen_style = PENSTYLE
        self.brush_active = False

        self.shape_mode = None  
        self.shape_start = None
        self.shape_end = None
        self.shape_preview_mode = False
        self.shape_preview_start = None
        self.shape_preview_end = None
        self.shape_preview_points = []

        self.eyedropper_mode = False

        self.selection_mode = None  
        self.selection_active = False
        self.selection_rect = None
        self.selection_path = None
        self.selection_pixmap = None
        self.moving_selection = False
        self.selection_offset = QPoint(0, 0)
        self.selection_start = None

        self.move_mode = False
        self.move_rect = None
        self.move_pixmap = None
        self.move_offset = QPoint(0, 0)
        self.move_scale = 1.0
        self.move_rotation = 0.0
        self.move_dragging = False
        self.move_scaling = None  
        self.move_rotating = False
        self.move_last_pos = None
        self.move_original_pixmap = None
        self.move_original_rect = None
        self.move_scale_x = 1.0
        self.move_scale_y = 1.0

        self.text_preview_mode = False
        self.text_preview_pos = None
        self.text_mode = False
        self.text_options = {
            "font": QFont(FONT, TEXTSIZE),
            "color": QColor(TEXTCOLOR),
            "bold": TEXT_BOLD,
            "italic": TEXT_ITALIC,
            "underline": TEXT_UNDERLINE,
            "strikeout": TEXT_STRIKEOUT,
            "size": TEXTSIZE,
            "text": ""
        }

        self.setAttribute(Qt.WidgetAttribute.WA_TabletTracking, True)

    def _qimage_to_pil(self, qimg):
        qimg = qimg.convertToFormat(QImage.Format.Format_RGBA8888)
        width = qimg.width()
        height = qimg.height()
        ptr = qimg.bits()
        ptr.setsize(qimg.sizeInBytes())
        return Image.frombuffer("RGBA", (width, height), bytes(ptr), "raw", "RGBA", 0, 1)

    def _pil_to_qpixmap(self, pil_img):
        data = pil_img.tobytes("raw", "RGBA")
        qimg = QImage(data, pil_img.width, pil_img.height, QImage.Format.Format_RGBA8888)
        return QPixmap.fromImage(qimg)

    def _pil_to_qimage(self, pil_img):
        data = pil_img.tobytes("raw", "RGBA")
        qimg = QImage(data, pil_img.width, pil_img.height, QImage.Format.Format_RGBA8888)
        return qimg

    def _qpixmap_to_pil(self, qpixmap):
        qimg = qpixmap.toImage()
        qimg = qimg.convertToFormat(QImage.Format.Format_RGBA8888)
        width = qimg.width()
        height = qimg.height()
        ptr = qimg.bits()
        ptr.setsize(qimg.sizeInBytes())
        return Image.frombuffer("RGBA", (width, height), bytes(ptr), "raw", "RGBA", 0, 1)

    def save_state(self):
        self.history_index += 1

    def set_brush_active(self, active: bool):
        self.brush_active_changed.emit(active)  

    def set_text_mode(self, active: bool):
        self.text_mode = active

    def set_text_options(self, options: dict):
        self.text_options.update(options)

    def set_selection_mode(self, mode):
        # If we are activating a selection tool, clear any previous selection state
        # to prepare for a new one.
        if mode in ("rect", "ellipse", "lasso"):
            self.clear_selection_state()

        self.selection_mode = mode
        # If we are deactivating selection mode, keep the selection visible but stop interaction.
        if mode is None:
            self.selection_active = False

        self.update()

    def set_shape_mode(self, mode):
        """Set the current shape mode"""
        self.shape_mode = mode
        self.shape_preview_mode = False
        self.shape_preview_start = None
        self.shape_preview_end = None
        self.shape_preview_points = []
        print(f"Shape mode set to: {mode}")

    def set_pen_color(self, color: QColor):
        self.pen_color = color
        self.pen_color_changed.emit(color)

    def set_pen_width(self, width: int):
        self.pen_width = width

    def set_pen_line_style(self, line_style: Qt.PenStyle):
        self.pen_style = line_style
        self.pen_style_changed.emit()

    def set_zoom_level(self, zoom):
        """Set the zoom level with bounds checking"""
        self.zoom_level = max(0.1, min(50.0, zoom))

    def zoom_in_at_point(self, point=None):
        """Zoom in at a specific point or center"""
        if point is None:
            point = QPoint(self.width() // 2, self.height() // 2)
        
        # Convert screen point to canvas coordinates before zoom
        canvas_point = self.screen_to_canvas(point)
        
        old_scale = self.scale_factor
        self.scale_factor = min(self.max_scale, self.scale_factor * 1.2)
        
        if self.scale_factor != old_scale:
            # Calculate new screen position of the same canvas point
            new_screen_point = self.canvas_to_screen(canvas_point)
            
            # Adjust pan offset to keep the canvas point under the cursor
            self.pan_offset += point - new_screen_point
            self.update()

    def zoom_out_at_point(self, point=None):
        """Zoom out at a specific point or center"""
        if point is None:
            point = QPoint(self.width() // 2, self.height() // 2)
        
        # Convert screen point to canvas coordinates before zoom
        canvas_point = self.screen_to_canvas(point)
        
        old_scale = self.scale_factor
        self.scale_factor = max(self.min_scale, self.scale_factor / 1.2)
        
        if self.scale_factor != old_scale:
            # Calculate new screen position of the same canvas point
            new_screen_point = self.canvas_to_screen(canvas_point)
            
            # Adjust pan offset to keep the canvas point under the cursor
            self.pan_offset += point - new_screen_point
            self.update()

    def undo(self):
        if self.undo_stack:
            self.redo_stack.append(self.image.copy())
            self.image = self.undo_stack.pop()
            self.update()

    def redo(self):
        if self.redo_stack:
            self.undo_stack.append(self.image.copy())
            self.image = self.redo_stack.pop()
            self.update()

    def set_dash_pattern(self, pattern: list[float]):
        self.dash_pattern = pattern

    def get_scaled_mouse_pos(self, event: QMouseEvent):
        # Get the mouse position relative to the widget
        mouse_pos = event.position().toPoint()
        
        # Convert screen coordinates to image coordinates
        adjusted_pos = QPoint(
            int((mouse_pos.x() - self.pan_offset.x()) / self.zoom_level),
            int((mouse_pos.y() - self.pan_offset.y()) / self.zoom_level)
        )
        
        return adjusted_pos
    
    def get_scaled_mouse_pos(self, event):
        """Get mouse position in canvas coordinates"""
        return self.screen_to_canvas(event.position().toPoint())
    
    def get_scaled_mouse_pos_from_point(self, point):
        adjusted_pos = point - self.pan_offset
        return QPoint(int(adjusted_pos.x() / self.zoom_level), int(adjusted_pos.y() / self.zoom_level))
    
    def set_eyedropper_mode(self, active: bool):
        self.eyedropper_mode = active
        if active:
            self.setCursor(Qt.CursorShape.CrossCursor)
        else:
            self.unsetCursor()
        self.eyedropper_mode_changed.emit(active)

    def draw_selection_handles(self, painter, rect):
        """Draw selection handles around a rectangle"""
        handle_size = 8
        handle_color = QColor(SELCOLOR)
        
        painter.save()
        painter.setPen(QPen(handle_color, 2))
        painter.setBrush(QColor(255, 255, 255))
        
        # Draw handles at corners and midpoints
        handles = [
            rect.topLeft(),
            QPoint(rect.center().x(), rect.top()),
            rect.topRight(),
            QPoint(rect.right(), rect.center().y()),
            rect.bottomRight(),
            QPoint(rect.center().x(), rect.bottom()),
            rect.bottomLeft(),
            QPoint(rect.left(), rect.center().y())
        ]
        
        for handle in handles:
            handle_rect = QRect(handle.x() - handle_size//2, handle.y() - handle_size//2, 
                            handle_size, handle_size)
            painter.drawRect(handle_rect)
        
        painter.restore()

    def draw_move_handles(self, painter, rect):
        """Draw move handles around a rectangle"""
        handle_size = 8
        handle_color = QColor(255, 0, 0)
        
        painter.save()
        painter.setPen(QPen(handle_color, 2))
        painter.setBrush(QColor(255, 255, 255))
        
        # Draw handles at corners and midpoints
        handles = [
            rect.topLeft(),
            QPoint(rect.center().x(), rect.top()),
            rect.topRight(),
            QPoint(rect.right(), rect.center().y()),
            rect.bottomRight(),
            QPoint(rect.center().x(), rect.bottom()),
            rect.bottomLeft(),
            QPoint(rect.left(), rect.center().y())
        ]
        
        for handle in handles:
            handle_rect = QRect(handle.x() - handle_size//2, handle.y() - handle_size//2, 
                            handle_size, handle_size)
            painter.drawRect(handle_rect)
        
        painter.restore()

    def canvas_to_screen(self, canvas_point):
        """Convert canvas coordinates to screen coordinates"""
        widget_rect = self.rect()
        
        # Calculate where the image should be positioned (centered + pan offset)
        scaled_width = int(self.image.width() * self.scale_factor)
        scaled_height = int(self.image.height() * self.scale_factor)
        
        x_offset = (widget_rect.width() - scaled_width) // 2 + self.pan_offset.x()
        y_offset = (widget_rect.height() - scaled_height) // 2 + self.pan_offset.y()
        
        # Convert canvas point to screen point
        screen_x = int(canvas_point.x() * self.scale_factor + x_offset)
        screen_y = int(canvas_point.y() * self.scale_factor + y_offset)
        
        return QPoint(screen_x, screen_y)

    def screen_to_canvas(self, screen_point):
        """Convert screen coordinates to canvas coordinates"""
        widget_rect = self.rect()
        
        # Calculate where the image should be positioned (centered + pan offset)
        scaled_width = int(self.image.width() * self.scale_factor)
        scaled_height = int(self.image.height() * self.scale_factor)
        
        x_offset = (widget_rect.width() - scaled_width) // 2 + self.pan_offset.x()
        y_offset = (widget_rect.height() - scaled_height) // 2 + self.pan_offset.y()
        
        # Convert screen point to canvas point
        canvas_x = int((screen_point.x() - x_offset) / self.scale_factor)
        canvas_y = int((screen_point.y() - y_offset) / self.scale_factor)
        
        # Clamp to canvas bounds
        canvas_x = max(0, min(self.image.width() - 1, canvas_x))
        canvas_y = max(0, min(self.image.height() - 1, canvas_y))
        
        return QPoint(canvas_x, canvas_y)

    def mousePressEvent(self, event: QMouseEvent):
        if self.eyedropper_mode:
            if self.image.rect().contains(event.pos()):
                color = self.image.toImage().pixelColor(event.pos())
                self.set_pen_color(color)
                self.set_eyedropper_mode(False)
            return
        if event.button() == Qt.MouseButton.LeftButton:
            if self.text_mode:
                self.place_text_at_position(event.pos())
        # Middle mouse button for panning
        if event.button() == Qt.MouseButton.MiddleButton:
            self.pan_active = True
            self.pan_start = event.pos()
            self.setCursor(Qt.CursorShape.ClosedHandCursor)
            return
        
        # Left mouse button for drawing/selection
        if event.button() == Qt.MouseButton.LeftButton:
            canvas_pos = self.screen_to_canvas(event.pos())

            if self.selection_mode in ["rect", "ellipse", "lasso"]:
                self.start_selection(canvas_pos)
                return
            
            # Handle different modes
            if hasattr(self, 'shape_mode') and self.shape_mode:
                # Start shape preview
                self.shape_preview_mode = True
                self.shape_preview_start = canvas_pos
                self.shape_preview_end = canvas_pos
                if self.shape_mode in ["triangle", "right_triangle"]:
                    # Initialize triangle with first point
                    self.shape_preview_points = [canvas_pos, canvas_pos, canvas_pos]
                print(f"Started shape preview: {self.shape_mode} at {canvas_pos}")
            elif hasattr(self, 'move_mode') and self.move_mode:
                self.start_move(canvas_pos)
            elif hasattr(self, 'text_mode') and self.text_mode:
                self.start_text_input(canvas_pos)
            else:
                # Regular drawing
                self.drawing = True
                self.last_point = canvas_pos
                self.save_state()

    def mouseMoveEvent(self, event: QMouseEvent):
        # Handle panning
        if self.pan_active and event.buttons() & Qt.MouseButton.MiddleButton:
            delta = event.pos() - self.pan_start
            self.pan_offset += delta
            self.pan_start = event.pos()
            self.update()
            return
        
        canvas_pos = self.screen_to_canvas(event.pos())
        
        # Handle shape preview
        if self.shape_preview_mode and event.buttons() & Qt.MouseButton.LeftButton:
            self.shape_preview_end = canvas_pos
            if self.shape_mode == "triangle" and hasattr(self, 'shape_preview_points'):
                # Create an isosceles triangle
                start = self.shape_preview_start
                end = canvas_pos
                # Calculate third point to form a triangle
                mid_x = (start.x() + end.x()) // 2
                height = abs(end.y() - start.y())
                third_point = QPoint(mid_x, start.y() - height if end.y() > start.y() else start.y() + height)
                self.shape_preview_points = [start, end, third_point]
            elif self.shape_mode == "right_triangle" and hasattr(self, 'shape_preview_points'):
                # Create a right triangle
                start = self.shape_preview_start
                end = canvas_pos
                # Third point forms a right angle
                third_point = QPoint(end.x(), start.y())
                self.shape_preview_points = [start, end, third_point]
            self.update()
            return
        
        # Handle selection
        if self.selection_active and event.buttons() & Qt.MouseButton.LeftButton:
            if self.selection_mode == "rect" or self.selection_mode == "ellipse":
                self.selection_rect = QRect(self.selection_start, canvas_pos).normalized()
            elif self.selection_mode == "lasso":
                if self.selection_path:
                    self.selection_path.lineTo(QPointF(canvas_pos))
            self.update()
            return
        
        # Handle move mode
        if self.move_mode and hasattr(self, 'moving') and self.moving and event.buttons() & Qt.MouseButton.LeftButton:
            if hasattr(self, 'move_start'):
                delta = canvas_pos - self.move_start
                self.move_offset = delta
                self.update()
            return
        
        # Handle drawing
        if self.drawing and event.buttons() & Qt.MouseButton.LeftButton:
            if self.can_draw_at(canvas_pos):
                painter = QPainter(self.image)
                painter.setRenderHint(QPainter.RenderHint.Antialiasing)
                
                pen = QPen(self.pen_color, self.pen_width, self.pen_style, self.pen_cap, self.pen_join)
                painter.setPen(pen)
                
                painter.drawLine(self.last_point, canvas_pos)
                painter.end()
                
                self.last_point = canvas_pos
                self.update()


    def mouseReleaseEvent(self, event: QMouseEvent):
        if event.button() == Qt.MouseButton.MiddleButton:
            self.pan_active = False
            self.setCursor(Qt.CursorShape.ArrowCursor)
            return
        
        if event.button() == Qt.MouseButton.LeftButton:
            # Handle shape preview completion
            if self.shape_preview_mode:
                self.finish_shape_preview()
                return
            
            # Handle selection completion
            if self.selection_active:
                self.selection_active = False
                if self.selection_mode == "lasso" and self.selection_path:
                    # Close the lasso path
                    self.selection_path.closeSubpath()
                return
            
            # Handle move completion
            if self.move_mode and hasattr(self, 'moving') and self.moving:
                self.moving = False
                return
            
            # Handle drawing completion
            if self.drawing:
                self.drawing = False


    def wheelEvent(self, event):
    # Get mouse position for zoom centering
        mouse_pos = event.position().toPoint()
        
        if event.angleDelta().y() > 0:
            self.zoom_in_at_point(mouse_pos)
        else:
            self.zoom_out_at_point(mouse_pos)
    
    def paintEvent(self, event):
        """Paint the canvas"""
        canvas_painter = QPainter(self)
        canvas_painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        
        # Fill background
        canvas_painter.fillRect(self.rect(), QColor(240, 240, 240))
        
        # Calculate the position to center the image
        widget_rect = self.rect()
        scaled_width = int(self.image.width() * self.scale_factor)
        scaled_height = int(self.image.height() * self.scale_factor)
        
        # Center the image in the widget
        x = (widget_rect.width() - scaled_width) // 2 + self.pan_offset.x()
        y = (widget_rect.height() - scaled_height) // 2 + self.pan_offset.y()
        
        # Draw the scaled pixmap
        scaled_pixmap = self.image.scaled(QSize(scaled_width, scaled_height), Qt.AspectRatioMode.KeepAspectRatio, Qt.TransformationMode.SmoothTransformation)
        canvas_painter.drawPixmap(x, y, scaled_pixmap)
        
        # Draw shape preview
        if self.shape_preview_mode and self.shape_preview_start and self.shape_preview_end:
            start_screen = self.canvas_to_screen(self.shape_preview_start)
            end_screen = self.canvas_to_screen(self.shape_preview_end)
            
            preview_pen = QPen(self.pen_color, max(1, int(self.pen_width * self.scale_factor)), self.pen_style)
            preview_pen.setColor(QColor(self.pen_color.red(), self.pen_color.green(), self.pen_color.blue(), 128))
            canvas_painter.setPen(preview_pen)
            
            if self.shape_mode == "rect":
                rect = QRect(start_screen, end_screen).normalized()
                canvas_painter.drawRect(rect)
            elif self.shape_mode == "ellipse":
                rect = QRect(start_screen, end_screen).normalized()
                canvas_painter.drawEllipse(rect)
            elif self.shape_mode == "line":
                canvas_painter.drawLine(start_screen, end_screen)
            elif self.shape_mode in ["triangle", "right_triangle"] and hasattr(self, 'shape_preview_points') and len(self.shape_preview_points) >= 3:
                screen_points = [self.canvas_to_screen(p) for p in self.shape_preview_points]
                triangle = QPolygon(screen_points)
                canvas_painter.drawPolygon(triangle)
        
        # Draw selection
        if self.selection_rect:
            selection_pen = QPen(QColor(255, 0, 0), 2, Qt.PenStyle.DashLine)
            canvas_painter.setPen(selection_pen)
            
            screen_rect = QRect(
                self.canvas_to_screen(self.selection_rect.topLeft()),
                self.canvas_to_screen(self.selection_rect.bottomRight())
            ).normalized()
            
            if self.selection_mode == "rect":
                canvas_painter.drawRect(screen_rect)
            elif self.selection_mode == "ellipse":
                canvas_painter.drawEllipse(screen_rect)
        
        # Draw lasso selection path - PROPERLY FIXED QPoint to QPointF conversion
        if self.selection_path and not self.selection_path.isEmpty():
            selection_pen = QPen(QColor(255, 0, 0), 2, Qt.PenStyle.DashLine)
            canvas_painter.setPen(selection_pen)
            
            screen_path = QPainterPath()
            for i in range(self.selection_path.elementCount()):
                element = self.selection_path.elementAt(i)
                canvas_point = QPoint(int(element.x), int(element.y))
                screen_point = self.canvas_to_screen(canvas_point)
                # FIXED: Properly convert QPoint to QPointF
                if i == 0:
                    screen_path.moveTo(float(screen_point.x()), float(screen_point.y()))
                else:
                    screen_path.lineTo(float(screen_point.x()), float(screen_point.y()))
            canvas_painter.drawPath(screen_path)
        
    def copy_selection(self):
        clipboard = QApplication.clipboard()

        if not (self.selection_rect or self.selection_path):
            clipboard.setPixmap(self.image)
        elif self.selection_mode == "rect" and self.selection_rect:
            pixmap = self.image.copy(self.selection_rect)
            clipboard.setPixmap(pixmap)
        elif self.selection_mode == "ellipse" and self.selection_rect:
            mask = QPixmap(self.selection_rect.size())
            mask.fill(Qt.GlobalColor.transparent)
            mask_painter = QPainter(mask)
            mask_painter.setBrush(Qt.GlobalColor.white)
            mask_painter.setPen(Qt.PenStyle.NoPen)
            mask_painter.drawEllipse(QRect(QPoint(0,0), self.selection_rect.size()))
            mask_painter.end()
            temp = self.image.copy(self.selection_rect)
            temp.setMask(mask.createMaskFromColor(Qt.GlobalColor.transparent))
            clipboard.setPixmap(temp)
        elif self.selection_mode == "lasso" and self.selection_path:
            rect = self.selection_path.boundingRect().toRect()
            mask = QPixmap(rect.size())
            mask.fill(Qt.GlobalColor.transparent)
            mask_painter = QPainter(mask)
            mask_painter.setBrush(Qt.GlobalColor.white)
            mask_painter.setPen(Qt.PenStyle.NoPen)
            mask_painter.drawPath(self.selection_path.translated(-rect.topLeft()))
            mask_painter.end()
            temp = self.image.copy(rect)
            temp.setMask(mask.createMaskFromColor(Qt.GlobalColor.transparent))
            clipboard.setPixmap(temp)
        self.update()

    def cut_selection(self):
            self.copy_selection()
            painter = QPainter(self.image)
            painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_Clear)
            if self.selection_mode == "rect" and self.selection_rect:
                painter.fillRect(self.selection_rect, Qt.GlobalColor.transparent)
            elif self.selection_mode == "ellipse" and self.selection_rect:
                path = QPainterPath()
                path.addEllipse(QRectF(self.selection_rect))
                painter.fillPath(path, Qt.GlobalColor.transparent)
            elif self.selection_mode == "lasso" and self.selection_path:
                painter.fillPath(self.selection_path, Qt.GlobalColor.transparent)
            painter.end()
            self.clear_selection_state()
            self.update()


    def paste_selection(self):
        clipboard = QApplication.clipboard()
        pixmap = clipboard.pixmap()
        if not pixmap.isNull():
            pos = self.selection_rect.topLeft() if self.selection_rect else QPoint(0, 0)
            painter = QPainter(self.image)
            painter.drawPixmap(pos, pixmap)
            painter.end()
            self.update()
            self.move_mode = True
            self.move_pixmap = pixmap
            self.move_rect = QRect(pos, pixmap.size())
            self.move_offset = QPoint(0, 0)
            self.move_scale = 1.0
            self.move_rotation = 0.0
            self.move_original_pixmap = QPixmap(pixmap)
            self.move_original_rect = QRect(self.move_rect)

    def enable_move_selection(self):
        if self.selection_pixmap or self.selection_rect:
            self.move_mode = True
            if self.selection_pixmap:
                self.move_pixmap = self.selection_pixmap
                self.move_rect = QRect(self.selection_rect.topLeft(), self.selection_pixmap.size())
            elif self.selection_rect:
                self.move_pixmap = self.image.copy(self.selection_rect)
                self.move_rect = self.selection_rect
            self.move_offset = QPoint(0, 0)
            self.move_scale = 1.0
            self.move_rotation = 0.0
            self.move_original_pixmap = QPixmap(self.move_pixmap)
            self.move_original_rect = QRect(self.move_rect)
            self.update()

    def can_draw_at(self, pos: QPoint):
        """Check if drawing is allowed at the given position"""
        # If no selection is active, allow drawing anywhere
        if not self.selection_rect and not self.selection_path:
            return True
        
        # If there's a rectangular selection, only allow drawing inside it
        if self.selection_mode == "rect" and self.selection_rect:
            return self.selection_rect.normalized().contains(pos)
        
        # If there's an elliptical selection, only allow drawing inside the ellipse
        elif self.selection_mode == "ellipse" and self.selection_rect:
            rect = self.selection_rect.normalized()
            if rect.width() == 0 or rect.height() == 0:
                return False
            
            # Calculate ellipse parameters
            rx = rect.width() / 2.0
            ry = rect.height() / 2.0
            cx = rect.center().x()
            cy = rect.center().y()
            
            # Check if point is inside ellipse using the ellipse equation
            dx = pos.x() - cx
            dy = pos.y() - cy
            return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1.0
        
        # If there's a lasso selection, only allow drawing inside the path
        elif self.selection_mode == "lasso" and self.selection_path:
            return self.selection_path.contains(QPointF(pos))
        
        return True

    def draw_with_restriction(self, painter, start_pos, end_pos):
        """Draw a line segment only within the selection area"""
        if not self.selection_rect and not self.selection_path:
            # No selection, draw normally
            painter.drawLine(start_pos, end_pos)
            return
    
        # If there's a selection, we need to clip the drawing
        if self.selection_mode == "rect" and self.selection_rect:
            # Set clipping rectangle
            painter.setClipRect(self.selection_rect.normalized())
            painter.drawLine(start_pos, end_pos)
            painter.setClipping(False)
        
        elif self.selection_mode == "ellipse" and self.selection_rect:
            # Set clipping path for ellipse
            clip_path = QPainterPath()
            clip_path.addEllipse(QRectF(self.selection_rect.normalized()))
            painter.setClipPath(clip_path)
            painter.drawLine(start_pos, end_pos)
            painter.setClipping(False)
        
        elif self.selection_mode == "lasso" and self.selection_path:
            # Set clipping path for lasso
            painter.setClipPath(self.selection_path)
            painter.drawLine(start_pos, end_pos)
            painter.setClipping(False)
        
        else:
            # Fallback to normal drawing
            painter.drawLine(start_pos, end_pos)

    def set_pen_cap_style(self, cap_style: Qt.PenCapStyle):
        self.pen_cap = cap_style
        self.pen_style_changed.emit()

    def set_pen_join_style(self, join_style: Qt.PenJoinStyle):
        self.pen_join = join_style
        self.pen_style_changed.emit()

    def set_pen_line_style(self, line_style: Qt.PenStyle):
        self.pen_line = line_style

    def set_pixmap(self, pixmap: QPixmap):
        self.image = pixmap
        self.update()

    def set_blur_radius(self, radius):
        self.blur_radius = radius
    
    def remove_blur(self):
        self.setGraphicsEffect(None)

    def apply_gradient(self, color1=QColor("white"), color2=QColor("blue")):
        painter = QPainter(self.image)
        
        # Determine the gradient area and create appropriate gradient
        if self.selection_mode == "rect" and self.selection_rect:
            gradient = QLinearGradient(
                QPointF(self.selection_rect.topLeft()), 
                QPointF(self.selection_rect.topRight())
            )
            gradient.setColorAt(0, color1)
            gradient.setColorAt(1, color2)
            painter.fillRect(self.selection_rect, gradient)
        elif self.selection_mode == "ellipse" and self.selection_rect:
            gradient = QLinearGradient(
                QPointF(self.selection_rect.topLeft()), 
                QPointF(self.selection_rect.topRight())
            )
            gradient.setColorAt(0, color1)
            gradient.setColorAt(1, color2)
            path = QPainterPath()
            path.addEllipse(QRectF(self.selection_rect))
            painter.fillPath(path, gradient)
        elif self.selection_mode == "lasso" and self.selection_path:
            # Get bounding rect of lasso selection for gradient direction
            bounding_rect = self.selection_path.boundingRect()
            gradient = QLinearGradient(
                bounding_rect.topLeft(), 
                bounding_rect.topRight()
            )
            gradient.setColorAt(0, color1)
            gradient.setColorAt(1, color2)
            painter.fillPath(self.selection_path, gradient)
        else:
            # Apply to entire canvas if no selection
            gradient = QLinearGradient(0.0, 0.0, float(self.image.width()), 0.0)
            gradient.setColorAt(0, color1)
            gradient.setColorAt(1, color2)
            painter.fillRect(self.image.rect(), gradient)

        painter.end()
        self.update()

    def tabletEvent(self, event: QTabletEvent):
        if hasattr(self, "brush_active") and self.brush_active:
            pressure = event.pressure()
            dynamic_width = int(2 + pressure * 28)
            self.set_pen_width(dynamic_width)
            
            # Convert screen coordinates to image coordinates
            screen_pos = event.position().toPoint()
            image_pos = QPoint(
                int((screen_pos.x() - self.pan_offset.x()) / self.zoom_level),
                int((screen_pos.y() - self.pan_offset.y()) / self.zoom_level)
            )
            
            if event.type() == QEvent.Type.TabletPress:
                self.drawing = True
                self.last_point = image_pos
                event.accept()
            elif event.type() == QEvent.Type.TabletMove and self.drawing:
                if self.can_draw_at(image_pos):
                    painter = QPainter(self.image)
                    painter.setRenderHint(QPainter.RenderHint.Antialiasing)
                    pen = QPen(self.pen_color, dynamic_width, self.pen_style, self.pen_cap, self.pen_join)
                    painter.setPen(pen)
                    painter.drawLine(self.last_point, image_pos)
                    painter.end()
                    self.last_point = image_pos
                    self.update()
                event.accept()
            elif event.type() == QEvent.Type.TabletRelease:
                self.drawing = False
                event.accept()
        else:
            event.ignore()

    def fill_selection(self, color: QColor):
        painter = QPainter(self.image)
        painter.setBrush(color)
        painter.setPen(Qt.PenStyle.NoPen)
        
        if self.selection_mode == "rect" and self.selection_rect:
            painter.fillRect(self.selection_rect, color)
        elif self.selection_mode == "ellipse" and self.selection_rect:
            path = QPainterPath()
            path.addEllipse(QRectF(self.selection_rect))
            painter.fillPath(path, color)
        elif self.selection_mode == "lasso" and self.selection_path:
            painter.fillPath(self.selection_path, color)
        else:
            # Fill entire canvas if no selection
            painter.fillRect(self.image.rect(), color)
        
        painter.end()
        self.update()

    def disable_move_mode(self):

        if self.move_mode and self.move_pixmap and self.move_rect:
            painter = QPainter(self.image)
            painter.save()

            target_rect = QRect(
                self.move_rect.topLeft() + self.move_offset,
                QSize(
                    int(self.move_original_pixmap.width() * self.move_scale_x),
                    int(self.move_original_pixmap.height() * self.move_scale_y)
                )
            )

            transform = QTransform()
            center = target_rect.center()
            transform.translate(center.x(), center.y())
            transform.rotate(self.move_rotation)
            transform.translate(-center.x(), -center.y())
            painter.setTransform(transform)
            painter.drawPixmap(target_rect, self.move_original_pixmap)
            painter.restore()

        self.move_mode = False
        self.move_dragging = False
        self.move_scaling = None
        self.move_rotating = False
        self.move_last_pos = None
        self.move_pixmap = None
        self.move_rect = None
        self.move_offset = QPoint(0, 0)
        self.move_scale_x = 1.0
        self.move_scale_y = 1.0
        self.move_rotation = 0.0
        self.move_original_pixmap = None
        self.move_original_rect = None
        self.update()

    def _apply_filter_to_selection(self, filter_func):
    # Save state for undo
        self.save_state()
        
        if self.selection_mode == "rect" and self.selection_rect:
            # Extract the selected rectangular area
            selected_image = self.image.toImage().copy(self.selection_rect)
            pil_img = self._qimage_to_pil(selected_image)
            processed_pil_img = filter_func(pil_img)
            processed_q_img = self._pil_to_qpixmap(processed_pil_img).toImage()
            
            # Paint the processed image back to the original position
            painter = QPainter(self.image)
            painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_SourceOver)
            painter.drawImage(self.selection_rect.topLeft(), processed_q_img)
            painter.end()
            
        elif self.selection_mode == "ellipse" and self.selection_rect:
            # Create elliptical mask
            mask_size = self.selection_rect.size()
            mask = QPixmap(mask_size)
            mask.fill(Qt.GlobalColor.transparent)
            mask_painter = QPainter(mask)
            mask_painter.setBrush(Qt.GlobalColor.white)
            mask_painter.setPen(Qt.PenStyle.NoPen)
            mask_painter.drawEllipse(QRect(QPoint(0, 0), mask_size))
            mask_painter.end()
            
            # Extract selected area and apply mask
            selected_pixmap = self.image.copy(self.selection_rect)
            selected_pixmap.setMask(mask.createMaskFromColor(Qt.GlobalColor.transparent))
            
            # Convert to PIL, apply filter, convert back
            selected_image = selected_pixmap.toImage()
            pil_img = self._qimage_to_pil(selected_image)
            processed_pil_img = filter_func(pil_img)
            processed_pixmap = self._pil_to_qpixmap(processed_pil_img)
            
            # Apply the mask to the processed image
            processed_pixmap.setMask(mask.createMaskFromColor(Qt.GlobalColor.transparent))
            
            # Paint back to canvas
            painter = QPainter(self.image)
            painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_SourceOver)
            painter.drawPixmap(self.selection_rect.topLeft(), processed_pixmap)
            painter.end()
            
        elif self.selection_mode == "lasso" and self.selection_path:
            # Get bounding rect of lasso selection
            bounding_rect = self.selection_path.boundingRect().toRect()
            
            # Create lasso mask
            mask = QPixmap(bounding_rect.size())
            mask.fill(Qt.GlobalColor.transparent)
            mask_painter = QPainter(mask)
            mask_painter.setBrush(Qt.GlobalColor.white)
            mask_painter.setPen(Qt.PenStyle.NoPen)
            # Translate path to mask coordinates - fix the type conversion
            translated_path = QPainterPath(self.selection_path)
            translated_path.translate(QPointF(-bounding_rect.topLeft().x(), -bounding_rect.topLeft().y()))
            mask_painter.fillPath(translated_path, Qt.GlobalColor.white)
            mask_painter.end()
            
            # Extract selected area and apply mask
            selected_pixmap = self.image.copy(bounding_rect)
            selected_pixmap.setMask(mask.createMaskFromColor(Qt.GlobalColor.transparent))
            
            # Convert to PIL, apply filter, convert back
            selected_image = selected_pixmap.toImage()
            pil_img = self._qimage_to_pil(selected_image)
            processed_pil_img = filter_func(pil_img)
            processed_pixmap = self._pil_to_qpixmap(processed_pil_img)
            
            # Apply the mask to the processed image
            processed_pixmap.setMask(mask.createMaskFromColor(Qt.GlobalColor.transparent))
            
            # Paint back to canvas
            painter = QPainter(self.image)
            painter.setCompositionMode(QPainter.CompositionMode.CompositionMode_SourceOver)
            painter.drawPixmap(bounding_rect.topLeft(), processed_pixmap)
            painter.end()
            
        else:
            # Apply to entire image if no selection
            pil_img = self._qimage_to_pil(self.image.toImage())
            processed_img = filter_func(pil_img)
            self.image = self._pil_to_qpixmap(processed_img)
        
        self.update()


    def _preview_filter(self, filter_func, original_image):
        """Apply filter to selection or entire image for preview"""
        if self.selection_path and not self.selection_path.isEmpty():
            # Get bounding rectangle
            bounding_rect = self.selection_path.boundingRect().toRect()
            
            # Extract the selected region
            selected_region = original_image.copy(bounding_rect)
            
            # Apply filter to the selected region
            filtered_region = filter_func(selected_region)
            
            # Create a copy of the original image
            result_image = original_image.copy()
            
            # Create a mask from the selection path
            mask = QPixmap(bounding_rect.size())
            mask.fill(Qt.GlobalColor.transparent)
            
            mask_painter = QPainter(mask)
            mask_painter.setRenderHint(QPainter.RenderHint.Antialiasing)
            
            # Fix: Convert QPoint to QPointF for translation
            path_in_mask = self.selection_path.translated(-bounding_rect.topLeft().x(), -bounding_rect.topLeft().y())
            
            mask_painter.fillPath(path_in_mask, Qt.GlobalColor.white)
            mask_painter.end()
            
            # Apply the mask to the filtered region
            filtered_region.setMask(mask.createMaskFromColor(Qt.GlobalColor.transparent, Qt.MaskMode.MaskOutColor))
            
            # Paint the filtered region onto the result
            result_painter = QPainter(result_image)
            result_painter.setRenderHint(QPainter.RenderHint.Antialiasing)
            result_painter.drawPixmap(bounding_rect.topLeft(), filtered_region)
            result_painter.end()
            
            return result_image
        else:
            # Apply filter to entire image
            return filter_func(original_image)


    def apply_contour(self):
        self._apply_filter_to_selection(lambda img: img.filter(ImageFilter.CONTOUR))

    def apply_detail(self):
        self._apply_filter_to_selection(lambda img: img.filter(ImageFilter.DETAIL))

    def apply_blur(self, radius):
        def blur_filter(img):
            return img.filter(ImageFilter.GaussianBlur(radius=radius))
        self._apply_filter_to_selection(blur_filter)

    def apply_emboss(self):
        self._apply_filter_to_selection(lambda img: img.filter(ImageFilter.EMBOSS))

    def apply_detail(self):
        self._apply_filter_to_selection(lambda img: img.filter(ImageFilter.DETAIL))

    def apply_find_edges(self):
        self._apply_filter_to_selection(lambda img: img.filter(ImageFilter.FIND_EDGES))
    
    def apply_edge_enhance(self):
        self._apply_filter_to_selection(lambda img: img.filter(ImageFilter.EDGE_ENHANCE))

    def apply_edge_enhance(self):
        self._apply_filter_to_selection(lambda img: img.filter(ImageFilter.EDGE_ENHANCE))

    def apply_sharpen(self):
        self._apply_filter_to_selection(lambda img: img.filter(ImageFilter.SHARPEN))

    def apply_smooth(self):
        self._apply_filter_to_selection(lambda img: img.filter(ImageFilter.SMOOTH))

    def apply_smooth_more(self):
        self._apply_filter_to_selection(lambda img: img.filter(ImageFilter.SMOOTH_MORE))

    def apply_unsharp_mask(self, radius=2, percent=150, threshold=3):
        self._apply_filter_to_selection(lambda img: img.filter(ImageFilter.UnsharpMask(radius=radius, percent=percent, threshold=threshold)))

    def invert_colors(self):
        from PIL import ImageOps
        def invert_filter(img):
            if img.mode == 'RGBA':
                r, g, b, a = img.split()
                rgb_img = Image.merge('RGB', (r, g, b))
                inverted_rgb = ImageOps.invert(rgb_img)
                return Image.merge('RGBA', (*inverted_rgb.split(), a))
            else:
                return ImageOps.invert(img)
        self._apply_filter_to_selection(invert_filter)

    def draw_text_at(self, pos: QPoint):


        painter = QPainter(self.image)
        font = QFont(self.text_options["font"])
        font.setPointSize(self.text_options["size"])
        font.setBold(self.text_options["bold"])
        font.setItalic(self.text_options["italic"])
        font.setUnderline(self.text_options["underline"])
        font.setStrikeOut(self.text_options["strikeout"])
        painter.setFont(font)
        painter.setPen(QPen(self.text_options["color"]))
        painter.drawText(pos, self.text_options["text"])
        painter.end()

    def mirror_horizontal(self):
        qimg = self.image.toImage().convertToFormat(QImage.Format.Format_RGBA8888)
        width = qimg.width()
        height = qimg.height()
        ptr = qimg.bits()
        ptr.setsize(qimg.sizeInBytes())
        pil_img = Image.frombuffer("RGBA", (width, height), bytes(ptr), "raw", "RGBA", 0, 1)

        mirrored = pil_img.transpose(Image.FLIP_LEFT_RIGHT)
        data = mirrored.tobytes("raw", "RGBA")
        qimg_mirrored = QImage(data, width, height, QImage.Format.Format_RGBA8888)
        self.image = QPixmap.fromImage(qimg_mirrored)
        self.update()

    def mirror_vertical(self):
        qimg = self.image.toImage().convertToFormat(QImage.Format.Format_RGBA8888)
        width = qimg.width()
        height = qimg.height()
        ptr = qimg.bits()
        ptr.setsize(qimg.sizeInBytes())
        pil_img = Image.frombuffer("RGBA", (width, height), bytes(ptr), "raw", "RGBA", 0, 1)

        mirrored = pil_img.transpose(Image.FLIP_TOP_BOTTOM)
        data = mirrored.tobytes("raw", "RGBA")
        qimg_mirrored = QImage(data, width, height, QImage.Format.Format_RGBA8888)
        self.image = QPixmap.fromImage(qimg_mirrored)
        self.update()

    def rotate_90_cw(self):
        qimg = self.image.toImage().convertToFormat(QImage.Format.Format_RGBA8888)
        width = qimg.width()
        height = qimg.height()
        ptr = qimg.bits()
        ptr.setsize(qimg.sizeInBytes())
        pil_img = Image.frombuffer("RGBA", (width, height), bytes(ptr), "raw", "RGBA", 0, 1)

        rotated = pil_img.transpose(Image.ROTATE_270)
        data = rotated.tobytes("raw", "RGBA")
        qimg_rotated = QImage(data, rotated.width, rotated.height, QImage.Format.Format_RGBA8888)
        self.image = QPixmap.fromImage(qimg_rotated)
        self.update()

    def rotate_90_ccw(self):
        qimg = self.image.toImage().convertToFormat(QImage.Format.Format_RGBA8888)
        width = qimg.width()
        height = qimg.height()
        ptr = qimg.bits()
        ptr.setsize(qimg.sizeInBytes())
        pil_img = Image.frombuffer("RGBA", (width, height), bytes(ptr), "raw", "RGBA", 0, 1)

        rotated = pil_img.transpose(Image.ROTATE_90)
        data = rotated.tobytes("raw", "RGBA")
        qimg_rotated = QImage(data, rotated.width, rotated.height, QImage.Format.Format_RGBA8888)
        self.image = QPixmap.fromImage(qimg_rotated)
        self.update()

    def crop_to_selection(self):
        if not self.selection_rect or self.selection_rect.isNull():
            return  

        qimg = self.image.toImage().convertToFormat(QImage.Format.Format_RGBA8888)

        crop_rect = self.selection_rect.intersected(qimg.rect())  
        cropped = qimg.copy(crop_rect)

        self.image = QPixmap.fromImage(cropped)

    def resize_canvas(self):
        """Open dialog to resize the canvas"""
        from canvas_resize_dialog import CanvasResizeDialog
        from PyQt6.QtWidgets import QDialog
        from PyQt6.QtGui import QPainter, QImage
        from PyQt6.QtCore import Qt
        
        dialog = CanvasResizeDialog(self.image.width(), self.image.height())
        if dialog.exec() == QDialog.DialogCode.Accepted:
            new_width, new_height = dialog.get_values()
            
            # Create new image with new dimensions
            new_image = QImage(int(new_width), int(new_height), QImage.Format.Format_ARGB32)
            new_image.fill(Qt.GlobalColor.white)
            
            # Paint the old image onto the new image
            painter = QPainter(new_image)
            painter.drawImage(0, 0, self.image)
            painter.end()
            
            # Save current state for undo
            if hasattr(self, 'undo_stack'):
                self.undo_stack.append(self.image.copy())
                if len(self.undo_stack) > 50:
                    self.undo_stack.pop(0)
            if hasattr(self, 'redo_stack'):
                self.redo_stack.clear()
            
            # Update the canvas
            self.image = new_image
            self.setFixedSize(int(new_width), int(new_height))
            self.update()

    def set_text_preview_mode(self, enabled):
        """Enable/disable text preview mode where text follows cursor"""
        self.text_preview_mode = enabled
        if enabled:
            self.setCursor(Qt.CursorShape.CrossCursor)
            self.text_preview_pos = QPoint(0, 0)
        else:
            self.setCursor(Qt.CursorShape.ArrowCursor)
            self.text_preview_pos = None
        self.update()

    def place_text_at_position(self, position):
        """Place text at the specified position with current text options"""
        if not hasattr(self, 'text_options') or not self.text_options.get('text'):
            return
        
        # Save current state for undo
        self.undo_stack.append(self.image.copy())
        self.redo_stack.clear()
        
        painter = QPainter(self.image)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        
        # Set up font
        font = self.text_options.get('font', QFont())
        font.setPointSize(self.text_options.get('size', 32))
        font.setBold(self.text_options.get('bold', False))
        font.setItalic(self.text_options.get('italic', False))
        font.setUnderline(self.text_options.get('underline', False))
        font.setStrikeOut(self.text_options.get('strikeout', False))
        
        painter.setFont(font)
        painter.setPen(self.text_options.get('color', QColor(0, 0, 0)))
        
        # Draw the text
        painter.drawText(position, self.text_options.get('text', ''))
        painter.end()
        
        self.update()

    def start_selection(self, pos):
        """Start a new selection at the given position"""
        # Clear any existing selection before starting a new one.
        self.clear_selection_state()
        self.selection_active = True
        self.selection_start = pos
        if self.selection_mode == "lasso":
            self.selection_path = QPainterPath()
            self.selection_path.moveTo(QPointF(pos.x(), pos.y()))

    def start_shape_preview(self, pos):
        """Start shape preview mode"""
        if self.shape_mode:
            self.shape_preview_mode = True
            self.shape_preview_start = pos
            self.shape_preview_end = pos
            if self.shape_mode in ["triangle", "right_triangle"]:
                self.shape_preview_points = [pos, pos, pos]

    def update_shape_preview(self, pos):
        """Update shape preview with new position"""
        if self.shape_preview_mode:
            self.shape_preview_end = pos
            if self.shape_mode == "triangle" and len(self.shape_preview_points) >= 2:
                # Update the second point for triangle
                if len(self.shape_preview_points) == 2:
                    self.shape_preview_points[1] = pos
                elif len(self.shape_preview_points) == 3:
                    self.shape_preview_points[2] = pos
            self.update()

    def finish_shape_preview(self):
        """Finish shape preview and draw the actual shape"""
        if self.shape_preview_mode and self.shape_preview_start and self.shape_preview_end:
            self.save_state()  # Save for undo
            
            painter = QPainter(self.image)
            painter.setRenderHint(QPainter.RenderHint.Antialiasing)
            pen = QPen(self.pen_color, self.pen_width, self.pen_style, self.pen_cap, self.pen_join)
            painter.setPen(pen)
            
            if self.shape_mode == "rect":
                rect = QRect(self.shape_preview_start, self.shape_preview_end)
                painter.drawRect(rect.normalized())
            elif self.shape_mode == "ellipse":
                rect = QRect(self.shape_preview_start, self.shape_preview_end)
                painter.drawEllipse(rect.normalized())
            elif self.shape_mode == "line":
                painter.drawLine(self.shape_preview_start, self.shape_preview_end)
            elif self.shape_mode in ["triangle", "right_triangle"] and hasattr(self, 'shape_preview_points') and len(self.shape_preview_points) >= 3:
                triangle = QPolygon(self.shape_preview_points)
                painter.drawPolygon(triangle)
            
            painter.end()
            
            # Clear preview
            self.shape_preview_mode = False
            self.shape_preview_start = None
            self.shape_preview_end = None
            if hasattr(self, 'shape_preview_points'):
                self.shape_preview_points = []
            self.shape_mode = None  # Disable shape mode after drawing
            self.update()

    def cancel_shape_preview(self):
        """Cancel shape preview without drawing"""
        self.shape_preview_mode = False
        self.shape_preview_start = None
        self.shape_preview_end = None
        self.shape_preview_points = []
        self.update()

    def screen_to_canvas(self, screen_point):
        """Convert screen coordinates to canvas coordinates"""
        widget_rect = self.rect()
        scaled_width = int(self.image.width() * self.scale_factor)
        scaled_height = int(self.image.height() * self.scale_factor)
        
        # Calculate image position (centered + pan offset)
        image_x = (widget_rect.width() - scaled_width) // 2 + self.pan_offset.x()
        image_y = (widget_rect.height() - scaled_height) // 2 + self.pan_offset.y()
        
        # Convert screen coordinates to canvas coordinates
        canvas_x = (screen_point.x() - image_x) / self.scale_factor
        canvas_y = (screen_point.y() - image_y) / self.scale_factor
        
        # Clamp to canvas bounds and convert to int
        canvas_x = max(0, min(self.image.width() - 1, int(canvas_x)))
        canvas_y = max(0, min(self.image.height() - 1, int(canvas_y)))
        
        return QPoint(canvas_x, canvas_y)

    def canvas_to_screen(self, canvas_point):
        """Convert canvas coordinates to screen coordinates"""
        widget_rect = self.rect()
        scaled_width = int(self.image.width() * self.scale_factor)
        scaled_height = int(self.image.height() * self.scale_factor)
        
        # Calculate image position (centered + pan offset)
        image_x = (widget_rect.width() - scaled_width) // 2 + self.pan_offset.x()
        image_y = (widget_rect.height() - scaled_height) // 2 + self.pan_offset.y()
        
        # Convert canvas coordinates to screen coordinates
        screen_x = int(canvas_point.x() * self.scale_factor + image_x)
        screen_y = int(canvas_point.y() * self.scale_factor + image_y)
        
        return QPoint(screen_x, screen_y)

    def draw_selection_handles(self, painter, rect):
        """Draw selection handles around a rectangle"""
        handle_size = 8
        handle_color = QColor(SELCOLOR)
        
        painter.save()
        painter.setPen(QPen(handle_color, 2))
        painter.setBrush(QColor(255, 255, 255))
        
        # Draw handles at corners and midpoints
        handles = [
            rect.topLeft(),
            QPoint(rect.center().x(), rect.top()),
            rect.topRight(),
            QPoint(rect.right(), rect.center().y()),
            rect.bottomRight(),
            QPoint(rect.center().x(), rect.bottom()),
            rect.bottomLeft(),
            QPoint(rect.left(), rect.center().y())
        ]
        
        for handle in handles:
            handle_rect = QRect(handle.x() - handle_size//2, handle.y() - handle_size//2, 
                               handle_size, handle_size)
            painter.drawRect(handle_rect)
        
        painter.restore()

    def draw_move_handles(self, painter, rect):
        """Draw move handles around a rectangle"""
        handle_size = 8
        handle_color = QColor(255, 0, 0)
        
        painter.save()
        painter.setPen(QPen(handle_color, 2))
        painter.setBrush(QColor(255, 255, 255))
        
        # Draw handles at corners and midpoints
        handles = [
            rect.topLeft(),
            QPoint(rect.center().x(), rect.top()),
            rect.topRight(),
            QPoint(rect.right(), rect.center().y()),
            rect.bottomRight(),
            QPoint(rect.center().x(), rect.bottom()),
            rect.bottomLeft(),
            QPoint(rect.left(), rect.center().y())
        ]
        
        for handle in handles:
            handle_rect = QRect(handle.x() - handle_size//2, handle.y() - handle_size//2, 
                               handle_size, handle_size)
            painter.drawRect(handle_rect)
        
        painter.restore()

    def zoom_in_at_point(self, point=None):
        """Zoom in at a specific point or center"""
        if point is None:
            point = QPoint(self.width() // 2, self.height() // 2)
        
        # Convert screen point to canvas coordinates before zoom
        canvas_point = self.screen_to_canvas(point)
        
        old_scale = self.scale_factor
        self.scale_factor = min(5.0, self.scale_factor * 1.2)  # max zoom 5x
        
        if self.scale_factor != old_scale:
            # Calculate new screen position of the same canvas point
            new_screen_point = self.canvas_to_screen(canvas_point)
            
            # Adjust pan offset to keep the canvas point under the cursor
            self.pan_offset += point - new_screen_point
            self.update()
    def zoom_out_at_point(self, point=None):
        """Zoom out at a specific point or center"""
        if point is None:
            point = QPoint(self.width() // 2, self.height() // 2)
        
        # Convert screen point to canvas coordinates before zoom
        canvas_point = self.screen_to_canvas(point)
        
        old_scale = self.scale_factor
        self.scale_factor = max(0.1, self.scale_factor / 1.2)  # min zoom 0.1x
        
        if self.scale_factor != old_scale:
            # Calculate new screen position of the same canvas point
            new_screen_point = self.canvas_to_screen(canvas_point)
            
            # Adjust pan offset to keep the canvas point under the cursor
            self.pan_offset += point - new_screen_point
            self.update()

    def reset_view(self):
        """Reset zoom and pan to default values"""
        self.zoom_level = 1.0
        self.pan_offset = QPoint(0, 0)
        self.update()

    def clear_selection_state(self):
            """Resets all attributes related to the current selection."""
            self.selection_active = False
            self.selection_rect = None
            self.selection_path = None
            self.selection_pixmap = None
            self.moving_selection = False
            self.selection_offset = QPoint(0, 0)
            self.selection_start = None

    def finish_selection(self):
        """Finish the current selection"""
        if self.selection_active:
            self.selection_active = False
            if self.selection_mode == "lasso" and self.selection_path:
                self.selection_path.closeSubpath()
            self.update()

    def start_text_input(self, pos):
        """Start text input at the given position"""
        self.text_input_pos = pos
        # For now, just disable text mode after clicking
        self.text_mode = False
        print(f"Text input started at {pos}")  # Debug

    def start_move(self, pos):
        """Start move operation at the given position"""
        if self.move_rect and self.move_rect.contains(pos):
            self.moving = True
            self.move_start = pos
        else:
            # If clicking outside move area, disable move mode
            self.move_mode = False
            self.move_rect = None
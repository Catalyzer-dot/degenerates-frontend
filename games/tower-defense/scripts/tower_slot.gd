extends Area2D

signal slot_clicked(slot)
signal slot_hovered(slot)
signal slot_unhovered(slot)

var occupied := false
var tower_instance: Node2D = null
var build_highlighted := false
var is_hovered := false
var pulse_phase := 0.0

@onready var sprite: Polygon2D = $Sprite2D
@onready var indicator: Polygon2D = $Indicator
@onready var icon: Polygon2D = $Icon

func _ready() -> void:
	input_pickable = true
	input_event.connect(_on_input_event)
	mouse_entered.connect(_on_mouse_entered)
	mouse_exited.connect(_on_mouse_exited)
	update_visual()

func _process(delta: float) -> void:
	if not occupied and (build_highlighted or is_hovered):
		pulse_phase = fmod(pulse_phase + delta * 3.8, TAU)
		queue_redraw()

func _on_input_event(_viewport, event, _shape_idx) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		emit_signal("slot_clicked", self)

func _on_mouse_entered() -> void:
	is_hovered = true
	update_visual()
	emit_signal("slot_hovered", self)

func _on_mouse_exited() -> void:
	is_hovered = false
	update_visual()
	emit_signal("slot_unhovered", self)

func set_build_highlight(active: bool) -> void:
	build_highlighted = active
	update_visual()

func occupy(tower: Node2D) -> void:
	occupied = true
	tower_instance = tower
	build_highlighted = false
	is_hovered = false
	update_visual()

func release() -> void:
	occupied = false
	tower_instance = null
	update_visual()

func update_visual() -> void:
	if not is_node_ready():
		return
	queue_redraw()

func _draw() -> void:
	var pulse := 0.5 + 0.5 * sin(pulse_phase)
	var pad_pts := PackedVector2Array([
		Vector2(-18, -24), Vector2(18, -24),
		Vector2(24, -18), Vector2(24, 18),
		Vector2(18, 24), Vector2(-18, 24),
		Vector2(-24, 18), Vector2(-24, -18)
	])
	var closed_pad := PackedVector2Array(pad_pts)
	closed_pad.append(pad_pts[0])

	if occupied:
		# Recessed obsidian socket beneath deployed tower
		draw_colored_polygon(pad_pts, Color(0.05, 0.068, 0.105, 0.72))
		draw_polyline(closed_pad, Color(0.22, 0.45, 0.62, 0.25), 1.0, true)
		return

	var base_fill := Color(0.068, 0.095, 0.155, 0.88)
	var edge_col := Color(0.22, 0.74, 0.97, 0.34)
	var corner_col := Color(0.22, 0.74, 0.97, 0.62)
	var cross_col := Color(0.55, 0.86, 0.98, 0.45)

	if build_highlighted and is_hovered:
		base_fill = Color(0.08, 0.20, 0.24, 0.95)
		edge_col = Color(0.18, 0.83, 0.75, 0.92)
		corner_col = Color(0.55, 0.99, 0.92, 1.0)
		cross_col = Color(0.65, 1.0, 0.94, 0.95)
	elif build_highlighted:
		base_fill = Color(0.075, 0.145, 0.205, 0.92)
		edge_col = Color(0.18, 0.83, 0.75, 0.55 + 0.32 * pulse)
		corner_col = Color(0.36, 0.92, 0.86, 0.78 + 0.2 * pulse)
		cross_col = Color(0.45, 0.94, 0.88, 0.68 + 0.22 * pulse)
	elif is_hovered:
		base_fill = Color(0.09, 0.135, 0.21, 0.92)
		edge_col = Color(0.35, 0.82, 0.98, 0.68)
		corner_col = Color(0.62, 0.90, 1.0, 0.9)
		cross_col = Color(0.72, 0.94, 1.0, 0.75)

	# Chamfered octagonal tech foundation
	draw_colored_polygon(pad_pts, base_fill)
	draw_polyline(closed_pad, edge_col, 1.3, true)

	# Subtle inner recessed circle
	draw_arc(Vector2.ZERO, 14.0, 0.0, TAU, 24, Color(edge_col.r, edge_col.g, edge_col.b, edge_col.a * 0.55), 1.0, true)

	# Four-corner tactical crosshair brackets
	var b := 21.0
	var arm := 7.0
	for sx: float in [-1.0, 1.0]:
		for sy: float in [-1.0, 1.0]:
			var cx: float = sx * b
			var cy: float = sy * b
			draw_line(Vector2(cx, cy), Vector2(cx - sx * arm, cy), corner_col, 1.8, true)
			draw_line(Vector2(cx, cy), Vector2(cx, cy - sy * arm), corner_col, 1.8, true)

	# Center precision '+' deployment crosshair
	draw_line(Vector2(-7.0, 0.0), Vector2(7.0, 0.0), cross_col, 1.6, true)
	draw_line(Vector2(0.0, -7.0), Vector2(0.0, 7.0), cross_col, 1.6, true)
	draw_circle(Vector2.ZERO, 1.8, corner_col)

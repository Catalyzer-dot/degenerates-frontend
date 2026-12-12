extends Area2D

signal slot_clicked(slot)
signal slot_hovered(slot)
signal slot_unhovered(slot)

const BASE_SCALE := Vector2(0.25, 0.25)

var occupied := false
var tower_instance: Node2D = null
var build_highlighted := false
var is_hovered := false
var pulse_phase := 0.0

@onready var slot_visual: Sprite2D = $SlotVisual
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
	if not slot_visual:
		return
	if not occupied and (build_highlighted or is_hovered):
		pulse_phase = fmod(pulse_phase + delta * 3.4, TAU)
		var pulse := 0.5 + 0.5 * sin(pulse_phase)
		if build_highlighted and is_hovered:
			slot_visual.modulate.a = 1.0
			slot_visual.scale = BASE_SCALE * (1.03 + 0.025 * pulse)
		elif build_highlighted:
			slot_visual.modulate.a = 0.80 + 0.20 * pulse
			slot_visual.scale = BASE_SCALE * (1.0 + 0.025 * pulse)
		else:
			slot_visual.modulate.a = 0.92 + 0.08 * pulse
			slot_visual.scale = BASE_SCALE * 1.02
	else:
		slot_visual.modulate.a = 1.0
		slot_visual.scale = BASE_SCALE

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
	if not is_node_ready() or not slot_visual:
		return
	var state := "idle"
	if occupied:
		state = "occupied"
	elif build_highlighted and is_hovered:
		state = "build_hover"
	elif build_highlighted:
		state = "build"
	elif is_hovered:
		state = "hover"

	slot_visual.texture = TowerArtFactory.get_slot_texture(state)
	slot_visual.scale = BASE_SCALE
	slot_visual.modulate = Color(1.0, 1.0, 1.0, 1.0)

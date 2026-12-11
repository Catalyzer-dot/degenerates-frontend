extends Area2D

signal slot_clicked(slot)

var occupied := false
var tower_instance: Node2D = null
var build_highlighted := false
var is_hovered := false

@onready var sprite: Polygon2D = $Sprite2D
@onready var indicator: Polygon2D = $Indicator
@onready var icon: Polygon2D = $Icon

func _ready():
	input_pickable = true
	input_event.connect(_on_input_event)
	mouse_entered.connect(_on_mouse_entered)
	mouse_exited.connect(_on_mouse_exited)
	update_visual()

func _on_input_event(_viewport, event, _shape_idx):
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		emit_signal("slot_clicked", self)

func _on_mouse_entered():
	is_hovered = true
	update_visual()

func _on_mouse_exited():
	is_hovered = false
	update_visual()

func set_build_highlight(active: bool):
	build_highlighted = active
	update_visual()

func occupy(tower: Node2D):
	occupied = true
	tower_instance = tower
	build_highlighted = false
	is_hovered = false
	update_visual()

func release():
	occupied = false
	tower_instance = null
	update_visual()

func update_visual():
	if not is_node_ready():
		return
	if occupied:
		sprite.modulate = Color(0.28, 0.3, 0.36, 0.45)
		indicator.visible = false
		if icon:
			icon.visible = false
	else:
		sprite.modulate = Color(0.35, 0.48, 0.56, 0.75)
		indicator.visible = true
		if icon:
			icon.visible = true
		if build_highlighted and is_hovered:
			indicator.modulate = Color(0.95, 1.0, 0.55, 0.92)
		elif build_highlighted:
			indicator.modulate = Color(0.95, 0.92, 0.45, 0.65)
		elif is_hovered:
			indicator.modulate = Color(0.75, 0.95, 0.9, 0.55)
		else:
			indicator.modulate = Color(0.6, 0.85, 0.78, 0.32)

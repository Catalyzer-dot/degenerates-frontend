extends Node2D

var active := false
var preview_pos := Vector2.ZERO
var preview_range := 200.0
var can_afford := true
var tower_type := "basic"
var dash_phase := 0.0

func set_preview(is_active: bool, pos: Vector2 = Vector2.ZERO, atk_range: float = 200.0, affordable: bool = true, t_type: String = "basic") -> void:
	active = is_active
	preview_pos = pos
	preview_range = atk_range
	can_afford = affordable
	tower_type = t_type
	queue_redraw()

func _process(delta: float) -> void:
	if active:
		dash_phase = fmod(dash_phase + delta * 0.45, TAU)
		queue_redraw()

func _draw() -> void:
	if not active:
		return

	var ring_col := Color(0.176, 0.831, 0.749, 0.85) if can_afford else Color(0.984, 0.443, 0.522, 0.88)
	var fill_col := Color(0.176, 0.831, 0.749, 0.075) if can_afford else Color(0.957, 0.247, 0.369, 0.10)
	if can_afford:
		match tower_type:
			"rapid":
				ring_col = Color(0.984, 0.749, 0.141, 0.86)
				fill_col = Color(0.984, 0.749, 0.141, 0.07)
			"slow":
				ring_col = Color(0.655, 0.545, 0.980, 0.86)
				fill_col = Color(0.404, 0.910, 0.976, 0.07)
			_:
				ring_col = Color(0.220, 0.741, 0.973, 0.86)
				fill_col = Color(0.220, 0.741, 0.973, 0.075)

	# Translucent range area fill
	draw_circle(preview_pos, preview_range, fill_col)

	# Crisp animated dashed tactical range circle
	var segments := 52
	var step := TAU / float(segments)
	for i in range(segments):
		var a0 := dash_phase + float(i) * step
		var a1 := a0 + step * 0.56
		draw_arc(preview_pos, preview_range, a0, a1, 4, ring_col, 1.8, true)

	# Cardinal calibration ticks
	for i in range(4):
		var a := float(i) * PI * 0.5
		var p1 := preview_pos + Vector2(cos(a), sin(a)) * (preview_range - 5.0)
		var p2 := preview_pos + Vector2(cos(a), sin(a)) * (preview_range + 4.0)
		draw_line(p1, p2, ring_col, 1.8, true)

	# Translucent holographic ghost preview of the selected turret
	var ghost_tex := TowerArtFactory.get_ui_icon_texture(tower_type)
	if ghost_tex:
		var ghost_rect := Rect2(preview_pos - Vector2(24.0, 24.0), Vector2(48.0, 48.0))
		var tint := Color(1.0, 1.0, 1.0, 0.58) if can_afford else Color(1.0, 0.45, 0.52, 0.55)
		draw_texture_rect(ghost_tex, ghost_rect, false, tint)
	draw_arc(preview_pos, 22.0, 0.0, TAU, 32, Color(ring_col.r, ring_col.g, ring_col.b, 0.72), 1.3, true)

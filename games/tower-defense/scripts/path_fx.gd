extends Node2D

var flow_phase := 0.0
var portal_angle := 0.0
var core_pulse := 0.0
var core_hit_flash := 0.0

@onready var path_node: Path2D = get_parent().get_node_or_null("Path2D")
@onready var spawn_point: Marker2D = get_parent().get_node_or_null("SpawnPoint")
@onready var end_point: Marker2D = get_parent().get_node_or_null("EndPoint")

func trigger_core_hit() -> void:
	core_hit_flash = 0.35

func _process(delta: float) -> void:
	flow_phase = fmod(flow_phase + delta * 68.0, 96.0)
	portal_angle = fmod(portal_angle + delta * 1.45, TAU)
	core_pulse = fmod(core_pulse + delta * 2.6, TAU)
	if core_hit_flash > 0.0:
		core_hit_flash = maxf(0.0, core_hit_flash - delta)
	queue_redraw()

func _draw() -> void:
	_draw_path_flow()
	_draw_spawn_portal()
	_draw_base_core()

func _draw_path_flow() -> void:
	if not path_node or not path_node.curve:
		return
	var curve := path_node.curve
	var total_len := curve.get_baked_length()
	if total_len <= 1.0:
		return

	var origin := path_node.position
	var spacing := 96.0
	var d := flow_phase
	while d < total_len - 18.0:
		if d > 22.0:
			var xf := curve.sample_baked_with_rotation(d)
			var pos := origin + xf.origin
			var rot := xf.get_rotation()
			var fwd := Vector2(cos(rot), sin(rot))
			var right := Vector2(-fwd.y, fwd.x)

			# Soft glowing energy dot + directional chevron
			draw_circle(pos, 5.5, Color(0.220, 0.741, 0.973, 0.16))
			draw_circle(pos, 2.3, Color(0.729, 0.937, 1.0, 0.82))

			var tip := pos + fwd * 8.5
			var left_wing := pos - fwd * 1.5 - right * 5.2
			var right_wing := pos - fwd * 1.5 + right * 5.2
			draw_polyline(
				PackedVector2Array([left_wing, tip, right_wing]),
				Color(0.220, 0.741, 0.973, 0.56),
				1.6,
				true
			)
		d += spacing

func _draw_spawn_portal() -> void:
	if not spawn_point:
		return
	var c := spawn_point.position
	var pulse := 0.5 + 0.5 * sin(core_pulse * 1.3)

	# Outer soft crimson-cyan dimensional aura
	draw_circle(c, 32.0 + pulse * 3.0, Color(0.957, 0.247, 0.369, 0.12))
	draw_circle(c, 23.0, Color(0.035, 0.055, 0.11, 0.92))

	# Outer rotating crimson-rose segmented warp arcs
	for i in range(4):
		var a0 := portal_angle + float(i) * PI * 0.5
		draw_arc(c, 25.5, a0, a0 + 0.95, 10, Color(0.984, 0.443, 0.522, 0.88), 2.4, true)
		draw_arc(c, 28.5, a0 + 0.15, a0 + 0.75, 8, Color(0.957, 0.247, 0.369, 0.45), 1.2, true)

	# Counter-rotating inner cyan dimensional blades
	for i in range(3):
		var a0 := -portal_angle * 1.6 + float(i) * TAU / 3.0
		draw_arc(c, 17.5, a0, a0 + 1.15, 10, Color(0.220, 0.741, 0.973, 0.92), 2.2, true)
		var p1 := c + Vector2(cos(a0), sin(a0)) * 9.0
		var p2 := c + Vector2(cos(a0 + 0.45), sin(a0 + 0.45)) * 17.5
		draw_line(p1, p2, Color(0.647, 0.953, 0.988, 0.72), 1.4, true)

	# Rift dark singularity + luminous core ring
	draw_circle(c, 9.0, Color(0.03, 0.04, 0.08, 1.0))
	draw_arc(c, 9.5, 0.0, TAU, 20, Color(0.984, 0.443, 0.522, 0.85), 1.5, true)
	draw_circle(c, 3.6 + pulse * 1.1, Color(0.92, 0.98, 1.0, 0.92))

func _draw_base_core() -> void:
	if not end_point:
		return
	var c := end_point.position
	var s := end_point.scale.x
	var pulse := 0.5 + 0.5 * sin(core_pulse)
	var hit_t := clampf(core_hit_flash / 0.35, 0.0, 1.0)

	var primary := Color(0.176, 0.831, 0.749, 1.0).lerp(Color(0.984, 0.443, 0.522, 1.0), hit_t)
	var bright := Color(0.647, 0.953, 0.988, 1.0).lerp(Color(1.0, 0.85, 0.88, 1.0), hit_t)

	# Breathing outer shield pulse wave
	var wave_r := (26.0 + pulse * 8.0) * s
	var wave_alpha := (1.0 - pulse) * 0.42 + hit_t * 0.35
	draw_arc(c, wave_r, 0.0, TAU, 32, Color(primary.r, primary.g, primary.b, wave_alpha), 2.0, true)

	# Outer hexagonal energy shield barrier
	var shield := PackedVector2Array()
	for i in range(6):
		var a := float(i) * PI / 3.0 + PI / 6.0
		shield.append(c + Vector2(cos(a), sin(a)) * (25.0 * s))
	draw_colored_polygon(shield, Color(primary.r, primary.g, primary.b, 0.14 + 0.08 * pulse))
	var closed_shield := PackedVector2Array(shield)
	closed_shield.append(shield[0])
	draw_polyline(closed_shield, Color(primary.r, primary.g, primary.b, 0.82), 2.0, true)

	# Armored inner octagonal socket
	var armor := PackedVector2Array()
	for i in range(8):
		var a := float(i) * PI / 4.0 + PI / 8.0
		armor.append(c + Vector2(cos(a), sin(a)) * (16.5 * s))
	draw_colored_polygon(armor, Color(0.055, 0.105, 0.155, 0.96))
	var closed_armor := PackedVector2Array(armor)
	closed_armor.append(armor[0])
	draw_polyline(closed_armor, Color(bright.r, bright.g, bright.b, 0.78), 1.4, true)

	# Glowing diamond energy core crystal
	var crystal := PackedVector2Array([
		c + Vector2(0, -10.5 * s),
		c + Vector2(8.5 * s, 0),
		c + Vector2(0, 10.5 * s),
		c + Vector2(-8.5 * s, 0)
	])
	draw_colored_polygon(crystal, primary)
	var inner_crystal := PackedVector2Array([
		c + Vector2(0, -5.5 * s),
		c + Vector2(4.5 * s, 0),
		c + Vector2(0, 5.5 * s),
		c + Vector2(-4.5 * s, 0)
	])
	draw_colored_polygon(inner_crystal, bright)

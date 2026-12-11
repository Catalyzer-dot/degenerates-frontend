extends Node2D

signal tower_selected(tower)

const BULLET = preload("res://scenes/bullet.tscn")
const SELL_REFUND_RATIO := 0.7

@export var attack_range := 200.0
@export var attack_speed := 1.0
@export var damage := 25.0
@export var bullet_speed := 450.0
@export var tower_color := Color(0.22, 0.74, 0.97, 1.0)
@export var bullet_color := Color(0.22, 0.74, 0.97, 1.0)
@export var slow_factor := 0.0
@export var slow_duration := 0.0
@export var splash_radius := 0.0

var tower_type := "basic"
var tower_name := "基础塔"
var level := 1
var max_level := 3
var total_invested := 50
var slot_ref: Node = null

var current_target: CharacterBody2D = null
var attack_timer := 0.0
var can_attack := true
var is_hovered := false
var is_selected := false

var recoil_offset := 0.0
var pulse_phase := 0.0

@onready var range_indicator: Polygon2D = $RangeIndicator
@onready var turret: Node2D = $Turret
@onready var turret_sprite: Polygon2D = $Turret/TurretSprite
@onready var base: Polygon2D = $Base
@onready var muzzle: Marker2D = $Turret/Muzzle
@onready var detection_area: Area2D = $DetectionArea
@onready var click_area: Area2D = $ClickArea
@onready var level_badge: Node2D = $LevelBadge

func _ready() -> void:
	# 独立复制 CircleShape2D，杜绝多座炮塔共享半径资源导致全图串改
	var collision_shape: CollisionShape2D = detection_area.get_node("CollisionShape2D")
	if collision_shape and collision_shape.shape:
		collision_shape.shape = collision_shape.shape.duplicate()

	if click_area:
		click_area.input_pickable = true
		click_area.mouse_entered.connect(_on_mouse_entered)
		click_area.mouse_exited.connect(_on_mouse_exited)
		click_area.input_event.connect(_on_click_area_input_event)

	_apply_visuals()
	_sync_range()
	_update_range_indicator()
	queue_redraw()

func apply_level_config(cfg: Dictionary) -> void:
	damage = float(cfg.get("damage", damage))
	attack_speed = float(cfg.get("attack_speed", attack_speed))
	attack_range = float(cfg.get("attack_range", attack_range))
	slow_factor = float(cfg.get("slow_factor", 0.0))
	slow_duration = float(cfg.get("slow_duration", 0.0))
	splash_radius = float(cfg.get("splash_radius", 0.0))
	if is_node_ready():
		_sync_range()
		_apply_visuals()
		queue_redraw()

func get_sell_refund() -> int:
	return int(floor(float(total_invested) * SELL_REFUND_RATIO))

func set_selected(selected: bool) -> void:
	is_selected = selected
	_update_range_indicator()
	queue_redraw()

func _sync_range() -> void:
	var collision_shape: CollisionShape2D = detection_area.get_node_or_null("CollisionShape2D")
	if collision_shape and collision_shape.shape is CircleShape2D:
		(collision_shape.shape as CircleShape2D).radius = attack_range
	if range_indicator:
		range_indicator.scale = Vector2.ONE * (attack_range / 50.0)

func _get_accent_color() -> Color:
	match tower_type:
		"rapid":
			return Color(0.984, 0.749, 0.141, 1.0) # #FBBF24
		"slow":
			return Color(0.655, 0.545, 0.980, 1.0) # #A78BFA
		_:
			return Color(0.220, 0.741, 0.973, 1.0) # #38BDF8

func _get_secondary_accent() -> Color:
	match tower_type:
		"rapid":
			return Color(0.996, 0.929, 0.678, 1.0) # #FEF3C7
		"slow":
			return Color(0.404, 0.910, 0.976, 1.0) # #67E8F9
		_:
			return Color(0.729, 0.902, 0.992, 1.0) # #BAE6FD

func _configure_muzzle_particles() -> void:
	var muzzle_flash = get_node_or_null("Turret/Muzzle/MuzzleFlash") as CPUParticles2D
	if not muzzle_flash:
		return
	var ramp := Gradient.new()
	match tower_type:
		"rapid":
			ramp.offsets = PackedFloat32Array([0.0, 0.38, 1.0])
			ramp.colors = PackedColorArray([
				Color(1.0, 0.98, 0.85, 1.0),
				Color(0.984, 0.749, 0.141, 0.9),
				Color(0.976, 0.451, 0.086, 0.0)
			])
			muzzle_flash.amount = 7
		"slow":
			ramp.offsets = PackedFloat32Array([0.0, 0.35, 0.72, 1.0])
			ramp.colors = PackedColorArray([
				Color(0.92, 0.99, 1.0, 1.0),
				Color(0.404, 0.910, 0.976, 0.9),
				Color(0.655, 0.545, 0.980, 0.55),
				Color(0.45, 0.35, 0.92, 0.0)
			])
			muzzle_flash.amount = 10
		_:
			ramp.offsets = PackedFloat32Array([0.0, 0.35, 1.0])
			ramp.colors = PackedColorArray([
				Color(0.92, 0.98, 1.0, 1.0),
				Color(0.220, 0.741, 0.973, 0.9),
				Color(0.008, 0.518, 0.780, 0.0)
			])
			muzzle_flash.amount = 9
	muzzle_flash.color_ramp = ramp

func _apply_visuals() -> void:
	var accent := _get_accent_color()
	if muzzle:
		match tower_type:
			"rapid":
				muzzle.position = Vector2(24.0 + (level - 1) * 1.5, 0.0)
			"slow":
				muzzle.position = Vector2(21.0 + (level - 1) * 1.5, 0.0)
			_:
				muzzle.position = Vector2(26.0 + (level - 1) * 2.0, 0.0)
	_configure_muzzle_particles()

	if level_badge:
		var pips := level_badge.get_children()
		for i in range(pips.size()):
			pips[i].visible = i < level
			if pips[i] is Polygon2D:
				(pips[i] as Polygon2D).color = accent.lightened(0.28) if level >= 3 else Color(0.984, 0.82, 0.32, 1.0)
	queue_redraw()

func _update_range_indicator() -> void:
	if range_indicator:
		# Soft translucent fill kept subtle; crisp dashed tactical ring is rendered in _draw()
		range_indicator.visible = is_hovered or is_selected
		if is_selected:
			range_indicator.color = Color(0.22, 0.74, 0.97, 0.08)
		else:
			range_indicator.color = Color(0.18, 0.83, 0.75, 0.06)

func _process(delta: float) -> void:
	pulse_phase = fmod(pulse_phase + delta * 2.4, TAU)

	var needs_redraw := false
	if recoil_offset > 0.001:
		recoil_offset = maxf(0.0, recoil_offset - delta * 34.0)
		needs_redraw = true

	# 冷却计时独立于是否有目标，空闲时充能完毕，首怪进圈瞬发开火
	if not can_attack:
		attack_timer += delta
		var cooldown := 1.0 / maxf(attack_speed, 0.01)
		if attack_timer >= cooldown:
			can_attack = true
			attack_timer = 0.0

	current_target = find_first_target()
	if current_target:
		var direction := (current_target.global_position - turret.global_position).normalized()
		var target_angle := direction.angle()
		if absf(angle_difference(turret.rotation, target_angle)) > 0.002:
			turret.rotation = target_angle
			needs_redraw = true
		if can_attack:
			shoot()
			can_attack = false
			attack_timer = 0.0
			needs_redraw = true

	if level >= 3 or is_selected or is_hovered or tower_type == "slow":
		needs_redraw = true

	if needs_redraw:
		queue_redraw()

func find_first_target() -> CharacterBody2D:
	var tree := get_tree()
	if not tree:
		return null
	var enemies := tree.get_nodes_in_group("enemies")
	var best_enemy: CharacterBody2D = null
	var best_distance := -1.0
	var range_sq := attack_range * attack_range

	for enemy in enemies:
		if not is_instance_valid(enemy) or enemy.get("is_dead"):
			continue
		if global_position.distance_squared_to(enemy.global_position) <= range_sq:
			var prog := float(enemy.get("distance"))
			if prog > best_distance:
				best_distance = prog
				best_enemy = enemy

	return best_enemy

func shoot() -> void:
	if not current_target or not is_instance_valid(current_target) or current_target.get("is_dead"):
		return

	var bullet = BULLET.instantiate()
	bullet.global_position = muzzle.global_position
	bullet.target = current_target
	var aim_dir := (current_target.global_position - muzzle.global_position)
	bullet.initial_direction = aim_dir.normalized() if aim_dir.length_squared() > 0.0001 else Vector2.RIGHT.rotated(turret.rotation)
	bullet.damage = damage
	bullet.speed = bullet_speed
	bullet.bullet_color = _get_accent_color()
	bullet.tower_type = tower_type
	bullet.slow_factor = slow_factor
	bullet.slow_duration = slow_duration
	bullet.splash_radius = splash_radius

	var scene_root := get_tree().current_scene
	if scene_root:
		scene_root.add_child(bullet)
	elif get_parent():
		get_parent().add_child(bullet)

	# 干脆 4px 开火后坐力回弹（纯表现层，不改变物理判定）
	recoil_offset = 4.0

	var muzzle_flash = get_node_or_null("Turret/Muzzle/MuzzleFlash")
	if muzzle_flash:
		muzzle_flash.restart()
		muzzle_flash.emitting = true

func _draw() -> void:
	var accent := _get_accent_color()
	var secondary := _get_secondary_accent()
	var pulse := 0.5 + 0.5 * sin(pulse_phase)

	# 1. Dashed tactical range circle on hover / selection
	if is_hovered or is_selected:
		var ring_color := Color(0.22, 0.74, 0.97, 0.78) if is_selected else Color(0.18, 0.83, 0.75, 0.58)
		_draw_dashed_circle(Vector2.ZERO, attack_range, ring_color, 1.8 if is_selected else 1.4, 48, 0.56)
		# Cardinal tactical range ticks
		for i in range(4):
			var a := i * PI * 0.5
			var p1 := Vector2(cos(a), sin(a)) * (attack_range - 5.0)
			var p2 := Vector2(cos(a), sin(a)) * (attack_range + 4.0)
			draw_line(p1, p2, ring_color, 1.8, true)

	# 2. Selection / Lv3 outer glow halo ring
	if is_selected:
		draw_arc(Vector2.ZERO, 26.5, 0.0, TAU, 36, Color(accent.r, accent.g, accent.b, 0.65), 1.8, true)
	if level >= 3:
		var aura_alpha := 0.24 + 0.16 * pulse
		draw_arc(Vector2.ZERO, 23.5, 0.0, TAU, 32, Color(accent.r, accent.g, accent.b, aura_alpha), 2.2, true)
		draw_arc(Vector2.ZERO, 25.5, 0.0, TAU, 32, Color(secondary.r, secondary.g, secondary.b, aura_alpha * 0.45), 1.0, true)

	# 3. Ground drop shadow
	draw_circle(Vector2(0, 3), 21.0, Color(0.01, 0.02, 0.04, 0.48))

	# 4. Base chassis (distinct per tower type + upgrade armor wings)
	match tower_type:
		"rapid":
			_draw_rapid_base(accent, secondary)
		"slow":
			_draw_slow_base(accent, secondary, pulse)
		_:
			_draw_basic_base(accent, secondary)

	# 5. Rotating turret assembly with 4px recoil kickback along local -X
	draw_set_transform(Vector2.ZERO, turret.rotation if turret else 0.0, Vector2.ONE)
	match tower_type:
		"rapid":
			_draw_rapid_turret(accent, secondary, pulse)
		"slow":
			_draw_slow_turret(accent, secondary, pulse)
		_:
			_draw_basic_turret(accent, secondary, pulse)
	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

func _make_regular_poly(sides: int, radius: float, rot_offset: float = 0.0) -> PackedVector2Array:
	var pts := PackedVector2Array()
	for i in range(sides):
		var a := rot_offset + float(i) * TAU / float(sides)
		pts.append(Vector2(cos(a) * radius, sin(a) * radius))
	return pts

func _draw_poly_outline(pts: PackedVector2Array, col: Color, width: float) -> void:
	var closed := PackedVector2Array(pts)
	closed.append(pts[0])
	draw_polyline(closed, col, width, true)

func _draw_basic_base(accent: Color, secondary: Color) -> void:
	# Octagonal heavy armored plinth
	var outer := _make_regular_poly(8, 21.0, PI / 8.0)
	var inner := _make_regular_poly(8, 15.0, PI / 8.0)
	draw_colored_polygon(outer, Color(0.075, 0.105, 0.165, 1.0))
	_draw_poly_outline(outer, Color(accent.r, accent.g, accent.b, 0.72), 1.6)
	draw_colored_polygon(inner, Color(0.11, 0.16, 0.25, 1.0))
	_draw_poly_outline(inner, Color(secondary.r, secondary.g, secondary.b, 0.35), 1.0)
	# Corner armor bolts
	for i in range(4):
		var a := PI * 0.25 + float(i) * PI * 0.5
		draw_circle(Vector2(cos(a), sin(a)) * 16.5, 1.8, Color(accent.r, accent.g, accent.b, 0.85))
	# Lv2+ metallic side armor brackets
	if level >= 2:
		for s in [-1.0, 1.0]:
			var wing := PackedVector2Array([
				Vector2(-10, s * 17), Vector2(10, s * 17),
				Vector2(14, s * 22.5), Vector2(-14, s * 22.5)
			])
			draw_colored_polygon(wing, Color(0.12, 0.18, 0.29, 1.0))
			_draw_poly_outline(wing, accent, 1.1)

func _draw_basic_turret(accent: Color, secondary: Color, pulse: float) -> void:
	var rx := -recoil_offset
	# Heavy single electromagnetic railgun barrel
	var barrel := PackedVector2Array([
		Vector2(rx + 2, -5.0), Vector2(rx + 25.0 + (level - 1) * 1.5, -3.6),
		Vector2(rx + 25.0 + (level - 1) * 1.5, 3.6), Vector2(rx + 2, 5.0)
	])
	draw_colored_polygon(barrel, Color(0.16, 0.24, 0.36, 1.0))
	_draw_poly_outline(barrel, Color(accent.r, accent.g, accent.b, 0.88), 1.3)
	# Plasma energy rail core stripe
	draw_line(
		Vector2(rx + 5, 0),
		Vector2(rx + 23.0 + (level - 1) * 1.5, 0),
		Color(secondary.r, secondary.g, secondary.b, 0.75 + 0.2 * pulse),
		2.2,
		true
	)
	# Muzzle brake
	var mx := rx + 23.0 + (level - 1) * 1.5
	draw_rect(Rect2(mx - 1.0, -5.0, 3.2, 10.0), accent)
	# Lv3 extended twin railgun prongs
	if level >= 3:
		draw_line(Vector2(rx + 10, -6.5), Vector2(rx + 26.5, -5.5), secondary, 1.6, true)
		draw_line(Vector2(rx + 10, 6.5), Vector2(rx + 26.5, 5.5), secondary, 1.6, true)
	# Armored turret breech housing
	var breech := PackedVector2Array([
		Vector2(rx - 12, -8.5), Vector2(rx + 6, -9.5),
		Vector2(rx + 11, -5.5), Vector2(rx + 11, 5.5),
		Vector2(rx + 6, 9.5), Vector2(rx - 12, 8.5),
		Vector2(rx - 15, 4.5), Vector2(rx - 15, -4.5)
	])
	draw_colored_polygon(breech, Color(0.11, 0.16, 0.26, 1.0))
	_draw_poly_outline(breech, accent, 1.4)
	# Glowing plasma core
	draw_circle(Vector2(rx - 2, 0), 4.6, Color(accent.r, accent.g, accent.b, 0.32))
	draw_circle(Vector2(rx - 2, 0), 2.8, secondary)

func _draw_rapid_base(accent: Color, secondary: Color) -> void:
	# Compact tactical hexagonal base
	var outer := _make_regular_poly(6, 19.5, 0.0)
	var inner := _make_regular_poly(6, 13.5, PI / 6.0)
	draw_colored_polygon(outer, Color(0.11, 0.095, 0.09, 1.0))
	_draw_poly_outline(outer, Color(accent.r, accent.g, accent.b, 0.76), 1.6)
	draw_colored_polygon(inner, Color(0.17, 0.135, 0.11, 1.0))
	_draw_poly_outline(inner, Color(secondary.r, secondary.g, secondary.b, 0.35), 1.0)
	if level >= 2:
		for i in range(3):
			var a := float(i) * TAU / 3.0 + PI / 6.0
			var p := Vector2(cos(a), sin(a)) * 18.0
			draw_circle(p, 2.6, Color(0.18, 0.13, 0.09, 1.0))
			draw_arc(p, 2.6, 0.0, TAU, 12, accent, 1.2, true)

func _draw_rapid_turret(accent: Color, secondary: Color, pulse: float) -> void:
	var rx := -recoil_offset
	var barrel_len := 23.0 + (level - 1) * 1.5
	# Twin narrow high-velocity autocannon barrels
	for s: float in [-1.0, 1.0]:
		var by: float = s * 4.4
		draw_rect(Rect2(rx + 2.0, by - 1.9, barrel_len - 2.0, 3.8), Color(0.22, 0.18, 0.16, 1.0))
		draw_rect(Rect2(rx + 2.0, by - 1.9, barrel_len - 2.0, 3.8), Color(accent.r, accent.g, accent.b, 0.85), false, 1.1)
		draw_rect(Rect2(rx + barrel_len - 2.5, by - 2.2, 2.8, 4.4), secondary)
	# Compact turret body + Lv2/Lv3 ammo drum wings
	if level >= 2:
		for s in [-1.0, 1.0]:
			draw_rect(Rect2(rx - 9.0, s * 8.5 - 2.5, 11.0, 5.0), Color(0.18, 0.14, 0.12, 1.0))
			draw_rect(Rect2(rx - 9.0, s * 8.5 - 2.5, 11.0, 5.0), accent, false, 1.1)
	var hull := PackedVector2Array([
		Vector2(rx - 11, -7.5), Vector2(rx + 6, -7.5),
		Vector2(rx + 9, -4.0), Vector2(rx + 9, 4.0),
		Vector2(rx + 6, 7.5), Vector2(rx - 11, 7.5),
		Vector2(rx - 13, 3.5), Vector2(rx - 13, -3.5)
	])
	draw_colored_polygon(hull, Color(0.15, 0.12, 0.11, 1.0))
	_draw_poly_outline(hull, accent, 1.4)
	# Glowing amber radiator heat-sink core
	draw_circle(Vector2(rx - 3, 0), 5.2, Color(accent.r, accent.g, accent.b, 0.34 + 0.18 * pulse))
	draw_circle(Vector2(rx - 3, 0), 3.1, secondary)
	if level >= 3:
		draw_line(Vector2(rx - 13, -6), Vector2(rx - 17, -9), accent, 1.8, true)
		draw_line(Vector2(rx - 13, 6), Vector2(rx - 17, 9), accent, 1.8, true)

func _draw_slow_base(accent: Color, secondary: Color, pulse: float) -> void:
	# Hexagonal cryo-prism emitter pedestal
	var outer := _make_regular_poly(6, 20.5, PI / 6.0)
	var inner := _make_regular_poly(6, 14.0, 0.0)
	draw_colored_polygon(outer, Color(0.08, 0.085, 0.165, 1.0))
	_draw_poly_outline(outer, Color(secondary.r, secondary.g, secondary.b, 0.72), 1.6)
	draw_colored_polygon(inner, Color(0.13, 0.125, 0.25, 1.0))
	_draw_poly_outline(inner, Color(accent.r, accent.g, accent.b, 0.55), 1.1)
	# Lv2+ cryo resonance shards
	if level >= 2:
		for i in range(6):
			var a := float(i) * PI / 3.0 + PI / 6.0
			var tip := Vector2(cos(a), sin(a)) * 23.0
			var base_p := Vector2(cos(a), sin(a)) * 18.0
			draw_line(base_p, tip, Color(secondary.r, secondary.g, secondary.b, 0.65 + 0.25 * pulse), 2.0, true)

func _draw_slow_turret(accent: Color, secondary: Color, pulse: float) -> void:
	var rx := -recoil_offset
	var reach := 20.0 + (level - 1) * 1.8
	# Twin angled cryo-prism emitter prongs
	for s in [-1.0, 1.0]:
		var prong := PackedVector2Array([
			Vector2(rx - 4, s * 7.5), Vector2(rx + reach, s * 4.2),
			Vector2(rx + reach - 4, s * 1.8), Vector2(rx + 1, s * 4.0)
		])
		draw_colored_polygon(prong, Color(0.16, 0.18, 0.34, 1.0))
		_draw_poly_outline(prong, secondary, 1.2)
	# Faceted hexagonal ice-violet crystal core
	var crystal := _make_regular_poly(6, 8.8 + (level - 1) * 0.7, 0.0)
	for i in range(crystal.size()):
		crystal[i].x += rx
	draw_colored_polygon(crystal, Color(accent.r, accent.g, accent.b, 0.85))
	_draw_poly_outline(crystal, secondary, 1.4)
	# Inner luminous diamond prism
	var core := PackedVector2Array([
		Vector2(rx + 6.5, 0), Vector2(rx, -4.5),
		Vector2(rx - 5.5, 0), Vector2(rx, 4.5)
	])
	draw_colored_polygon(core, Color(0.88, 0.98, 1.0, 0.85 + 0.15 * pulse))
	# Resonant frost arc in front of emitter
	draw_arc(
		Vector2(rx + reach - 2.0, 0),
		5.5 + pulse * 1.2,
		-0.75,
		0.75,
		10,
		Color(secondary.r, secondary.g, secondary.b, 0.75),
		1.5,
		true
	)

func _draw_dashed_circle(center: Vector2, radius: float, color: Color, width: float, segments: int, duty: float) -> void:
	var step := TAU / float(segments)
	for i in range(segments):
		var a0 := float(i) * step
		var a1 := a0 + step * duty
		draw_arc(center, radius, a0, a1, 4, color, width, true)

func _on_mouse_entered() -> void:
	is_hovered = true
	_update_range_indicator()
	queue_redraw()

func _on_mouse_exited() -> void:
	is_hovered = false
	_update_range_indicator()
	queue_redraw()

func _on_click_area_input_event(_viewport, event, _shape_idx) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		emit_signal("tower_selected", self)
		get_viewport().set_input_as_handled()

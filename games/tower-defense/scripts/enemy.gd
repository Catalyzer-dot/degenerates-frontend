extends CharacterBody2D

signal died(reward)
signal reached_end

const HUD_FONT := preload("res://fonts/NotoSansSC-Regular.ttf")

@export var speed := 100.0
@export var health := 100.0
@export var max_health := 100.0
@export var reward := 12

var path_curve: Curve2D = null
var path_origin := Vector2.ZERO
var path_length := 0.0
var distance := 0.0
var is_dead := false

var slow_factor := 0.0
var slow_timer := 0.0
var base_body_color := Color(0.95, 0.28, 0.38, 1.0)
var base_visual_scale := 1.0

var archetype := "normal" # "normal" | "fast" | "heavy"
var visual_heading := 0.0
var hit_flash_timer := 0.0
var anim_phase := 0.0

@onready var health_bar: ProgressBar = $HealthBar
@onready var body_polygon: Polygon2D = $Body
@onready var outline_line: Line2D = $Outline
@onready var eye_polygon: Polygon2D = $Eye

func setup(
	curve: Curve2D,
	origin: Vector2,
	enemy_hp: float,
	enemy_speed: float,
	enemy_reward: int,
	visual_scale: float = 1.0,
	body_color: Color = Color(0.85, 0.25, 0.25, 1.0)
) -> void:
	path_curve = curve
	path_origin = origin
	path_length = curve.get_baked_length() if curve else 0.0
	distance = 0.0
	max_health = enemy_hp
	health = enemy_hp
	speed = enemy_speed
	reward = enemy_reward
	base_visual_scale = visual_scale
	base_body_color = body_color

	if base_visual_scale >= 1.15:
		archetype = "heavy"
	elif speed >= 120.0:
		archetype = "fast"
	else:
		archetype = "normal"

	if path_curve and path_length > 0.0:
		var start_xf := path_curve.sample_baked_with_rotation(0.0)
		global_position = path_origin + start_xf.origin
		visual_heading = start_xf.get_rotation()

func _ready() -> void:
	add_to_group("enemies")
	if health_bar:
		health_bar.max_value = max_health
		health_bar.value = health
		var bar_y := -30.0 - maxf(0.0, (base_visual_scale - 1.0) * 16.0)
		health_bar.offset_top = bar_y
		health_bar.offset_bottom = bar_y + 6.0
		_update_health_bar_color()

	_configure_particle_ramps()
	queue_redraw()

func _configure_particle_ramps() -> void:
	var c := base_body_color
	var hit_p = get_node_or_null("HitParticles") as CPUParticles2D
	if hit_p:
		var hr := Gradient.new()
		hr.offsets = PackedFloat32Array([0.0, 0.38, 1.0])
		hr.colors = PackedColorArray([
			Color(1.0, 0.98, 0.92, 1.0),
			Color(c.r, c.g, c.b, 0.88),
			Color(c.r * 0.7, c.g * 0.6, c.b * 0.7, 0.0)
		])
		hit_p.color_ramp = hr

	var death_p = get_node_or_null("DeathParticles") as CPUParticles2D
	if death_p:
		var dr := Gradient.new()
		dr.offsets = PackedFloat32Array([0.0, 0.3, 0.72, 1.0])
		dr.colors = PackedColorArray([
			Color(1.0, 0.98, 0.88, 1.0),
			Color(1.0, 0.68, 0.25, 0.92),
			Color(c.r, c.g, c.b, 0.55),
			Color(c.r * 0.5, c.g * 0.3, c.b * 0.4, 0.0)
		])
		death_p.color_ramp = dr
		if archetype == "heavy":
			death_p.amount = 32
			death_p.scale_amount_max = 0.82

func _physics_process(delta: float) -> void:
	if is_dead or path_curve == null or path_length <= 0.0:
		return

	anim_phase = fmod(anim_phase + delta * 6.0, TAU)

	if hit_flash_timer > 0.0:
		hit_flash_timer = maxf(0.0, hit_flash_timer - delta)

	if slow_timer > 0.0:
		slow_timer -= delta
		if slow_timer <= 0.0:
			slow_timer = 0.0
			slow_factor = 0.0
			_update_slow_visual()

	var effective_speed := speed * (1.0 - slow_factor)
	distance += effective_speed * delta

	if distance >= path_length:
		_reach_end()
		return

	var xf := path_curve.sample_baked_with_rotation(distance)
	global_position = path_origin + xf.origin
	var heading := xf.get_rotation()
	visual_heading = lerp_angle(visual_heading, heading, minf(1.0, delta * 14.0))
	queue_redraw()

func apply_slow(factor: float, duration: float) -> void:
	if is_dead or factor <= 0.0 or duration <= 0.0:
		return
	var clamped := clampf(factor, 0.0, 0.75)
	if clamped >= slow_factor:
		slow_factor = clamped
		slow_timer = maxf(slow_timer, duration)
	else:
		# 弱减速不覆盖强减速倍率，仅适当维持最小余量
		slow_timer = maxf(slow_timer, duration * 0.5)
	_update_slow_visual()

func _update_slow_visual() -> void:
	queue_redraw()

func _update_health_bar_color() -> void:
	if not health_bar:
		return
	var fill_style = health_bar.get_theme_stylebox("fill")
	if fill_style is StyleBoxFlat:
		var ratio := clampf(health / maxf(max_health, 1.0), 0.0, 1.0)
		if ratio > 0.6:
			(fill_style as StyleBoxFlat).bg_color = Color(0.2, 0.86, 0.62, 1.0) # Emerald
		elif ratio > 0.3:
			(fill_style as StyleBoxFlat).bg_color = Color(0.98, 0.75, 0.14, 1.0) # Amber
		else:
			(fill_style as StyleBoxFlat).bg_color = Color(0.96, 0.25, 0.37, 1.0) # Rose

func take_damage(amount: float) -> void:
	if is_dead or amount <= 0.0:
		return

	health -= amount
	if health_bar:
		health_bar.value = maxf(health, 0.0)
		_update_health_bar_color()

	# 80ms 纯白受击高亮闪烁（Juice）
	hit_flash_timer = 0.08
	queue_redraw()

	var hit_particles = get_node_or_null("HitParticles")
	if hit_particles:
		hit_particles.restart()
		hit_particles.emitting = true

	if health <= 0.0:
		die()

func die() -> void:
	if is_dead:
		return
	is_dead = true
	remove_from_group("enemies")
	set_deferred("collision_layer", 0)
	set_deferred("collision_mask", 0)

	emit_signal("died", reward)
	_spawn_bounty_popup()

	var death_particles = get_node_or_null("DeathParticles")
	var parent_node = get_parent()
	if death_particles and parent_node:
		death_particles.reparent(parent_node)
		death_particles.global_position = global_position
		death_particles.restart()
		death_particles.emitting = true
		if death_particles.has_signal("finished"):
			death_particles.finished.connect(func():
				if is_instance_valid(death_particles):
					death_particles.queue_free()
			)
		var tree = get_tree()
		if tree:
			tree.create_timer(death_particles.lifetime + 0.5).timeout.connect(func():
				if is_instance_valid(death_particles):
					death_particles.queue_free()
			)

	queue_free()

func _spawn_bounty_popup() -> void:
	var parent_node := get_parent()
	if not parent_node:
		return
	var popup := Label.new()
	popup.text = "+$%d" % reward
	popup.z_index = 25
	popup.mouse_filter = Control.MOUSE_FILTER_IGNORE
	popup.add_theme_font_override("font", HUD_FONT)
	popup.add_theme_font_size_override("font_size", 14)
	popup.add_theme_color_override("font_color", Color(0.996, 0.843, 0.251, 1.0))
	popup.add_theme_color_override("font_outline_color", Color(0.03, 0.04, 0.07, 0.92))
	popup.add_theme_constant_override("outline_size", 3)
	popup.position = global_position + Vector2(-18.0, -24.0)
	parent_node.add_child(popup)

	var tw := parent_node.create_tween()
	tw.set_parallel(true)
	tw.set_ease(Tween.EASE_OUT)
	tw.set_trans(Tween.TRANS_CUBIC)
	tw.tween_property(popup, "position:y", popup.position.y - 28.0, 0.65)
	tw.tween_property(popup, "modulate:a", 0.0, 0.65)
	tw.chain().tween_callback(func():
		if is_instance_valid(popup):
			popup.queue_free()
	)

func _reach_end() -> void:
	if is_dead:
		return
	is_dead = true
	remove_from_group("enemies")
	set_deferred("collision_layer", 0)
	set_deferred("collision_mask", 0)
	emit_signal("reached_end")
	queue_free()

func _draw() -> void:
	var s := base_visual_scale
	var flash := hit_flash_timer > 0.0
	var slowed := slow_factor > 0.0
	var pulse := 0.5 + 0.5 * sin(anim_phase)

	var hull_col := Color.WHITE if flash else (base_body_color.lerp(Color(0.35, 0.85, 0.98, 1.0), 0.45) if slowed else base_body_color)
	var trim_col := Color.WHITE if flash else (Color(0.65, 0.96, 1.0, 1.0) if slowed else base_body_color.lightened(0.38))
	var dark_col := Color(0.95, 0.98, 1.0, 1.0) if flash else Color(0.08, 0.09, 0.14, 1.0)

	# Ground contact shadow
	draw_circle(Vector2(0, 4.0 * s), 11.5 * s, Color(0.01, 0.02, 0.04, 0.42))

	# Slow frost aura indicator
	if slowed:
		draw_arc(Vector2.ZERO, 16.5 * s, 0.0, TAU, 24, Color(0.404, 0.910, 0.976, 0.62), 1.6, true)

	draw_set_transform(Vector2.ZERO, visual_heading, Vector2(s, s))

	match archetype:
		"heavy":
			_draw_heavy_mecha(hull_col, trim_col, dark_col, flash, pulse)
		"fast":
			_draw_fast_raider(hull_col, trim_col, dark_col, flash, pulse)
		_:
			_draw_normal_drone(hull_col, trim_col, dark_col, flash, pulse)

	draw_set_transform(Vector2.ZERO, 0.0, Vector2.ONE)

func _draw_poly_closed(pts: PackedVector2Array, col: Color, width: float) -> void:
	var closed := PackedVector2Array(pts)
	closed.append(pts[0])
	draw_polyline(closed, col, width, true)

func _draw_normal_drone(hull_col: Color, trim_col: Color, dark_col: Color, flash: bool, pulse: float) -> void:
	# Rear thruster glow
	draw_circle(Vector2(-11.0, 0.0), 4.0 + pulse * 1.2, Color(trim_col.r, trim_col.g, trim_col.b, 0.35))
	# Streamlined triangular assault drone
	var wings := PackedVector2Array([
		Vector2(15.0, 0.0),
		Vector2(2.0, -7.5),
		Vector2(-10.5, -12.5),
		Vector2(-6.0, -3.5),
		Vector2(-11.0, 0.0),
		Vector2(-6.0, 3.5),
		Vector2(-10.5, 12.5),
		Vector2(2.0, 7.5)
	])
	draw_colored_polygon(wings, hull_col)
	_draw_poly_closed(wings, trim_col, 1.5)
	# Inner spine plate
	var core := PackedVector2Array([
		Vector2(10.0, 0.0), Vector2(-2.0, -4.2), Vector2(-6.5, 0.0), Vector2(-2.0, 4.2)
	])
	draw_colored_polygon(core, dark_col)
	# Glowing cockpit visor
	var visor := PackedVector2Array([
		Vector2(6.5, 0.0), Vector2(1.0, -2.4), Vector2(-1.5, 0.0), Vector2(1.0, 2.4)
	])
	draw_colored_polygon(visor, Color.WHITE if flash else Color(1.0, 0.94, 0.85, 0.95))

func _draw_fast_raider(hull_col: Color, trim_col: Color, dark_col: Color, flash: bool, pulse: float) -> void:
	# Twin afterburner trails
	draw_line(Vector2(-12.0, -3.0), Vector2(-18.0 - pulse * 3.0, -3.0), Color(trim_col.r, trim_col.g, trim_col.b, 0.7), 2.0, true)
	draw_line(Vector2(-12.0, 3.0), Vector2(-18.0 - pulse * 3.0, 3.0), Color(trim_col.r, trim_col.g, trim_col.b, 0.7), 2.0, true)
	# Sharp elongated diamond raider shuttle
	var fuselage := PackedVector2Array([
		Vector2(18.0, 0.0),
		Vector2(3.0, -5.5),
		Vector2(-6.0, -10.5),
		Vector2(-13.5, -5.0),
		Vector2(-9.5, 0.0),
		Vector2(-13.5, 5.0),
		Vector2(-6.0, 10.5),
		Vector2(3.0, 5.5)
	])
	draw_colored_polygon(fuselage, hull_col)
	_draw_poly_closed(fuselage, trim_col, 1.5)
	# Razor central stripe
	var stripe := PackedVector2Array([
		Vector2(13.5, 0.0), Vector2(-1.0, -2.5), Vector2(-7.0, 0.0), Vector2(-1.0, 2.5)
	])
	draw_colored_polygon(stripe, dark_col)
	draw_line(Vector2(1.0, 0.0), Vector2(10.5, 0.0), Color.WHITE if flash else Color(1.0, 0.95, 0.78, 0.95), 2.0, true)

func _draw_heavy_mecha(hull_col: Color, trim_col: Color, dark_col: Color, flash: bool, pulse: float) -> void:
	# Multi-layer hexagonal energy shield aura
	var shield_pts := PackedVector2Array()
	for i in range(6):
		var a := float(i) * PI / 3.0
		shield_pts.append(Vector2(cos(a) * (17.5 + pulse * 0.8), sin(a) * (17.5 + pulse * 0.8)))
	_draw_poly_closed(shield_pts, Color(trim_col.r, trim_col.g, trim_col.b, 0.42 + 0.22 * pulse), 1.6)

	# Heavy chamfered hexagonal armored hull
	var hex := PackedVector2Array()
	for i in range(6):
		var a := float(i) * PI / 3.0
		hex.append(Vector2(cos(a) * 14.0, sin(a) * 14.0))
	draw_colored_polygon(hex, hull_col)
	_draw_poly_closed(hex, trim_col, 1.8)

	# Twin heavy shoulder pauldrons
	for s in [-1.0, 1.0]:
		var pauldron := PackedVector2Array([
			Vector2(-7.0, s * 8.5), Vector2(6.0, s * 7.5),
			Vector2(4.0, s * 13.5), Vector2(-9.0, s * 12.5)
		])
		draw_colored_polygon(pauldron, dark_col)
		_draw_poly_closed(pauldron, trim_col, 1.2)

	# Inner armored core + glowing visor bar
	var inner := PackedVector2Array()
	for i in range(6):
		var a := float(i) * PI / 3.0 + PI / 6.0
		inner.append(Vector2(cos(a) * 7.5, sin(a) * 7.5))
	draw_colored_polygon(inner, dark_col)
	_draw_poly_closed(inner, trim_col, 1.1)
	draw_rect(Rect2(1.0, -4.0, 4.2, 8.0), Color.WHITE if flash else Color(1.0, 0.95, 0.78, 0.95))

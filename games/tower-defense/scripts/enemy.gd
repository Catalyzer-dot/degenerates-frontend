extends CharacterBody2D

signal died(reward)
signal reached_end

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
var base_body_color := Color(0.85, 0.25, 0.25, 1.0)
var base_visual_scale := 1.0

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
	if path_curve and path_length > 0.0:
		var start_xf := path_curve.sample_baked_with_rotation(0.0)
		global_position = path_origin + start_xf.origin

func _ready() -> void:
	add_to_group("enemies")
	if health_bar:
		health_bar.max_value = max_health
		health_bar.value = health
	if body_polygon:
		body_polygon.color = base_body_color
		body_polygon.scale = Vector2.ONE * base_visual_scale
	if outline_line:
		outline_line.default_color = base_body_color.darkened(0.35)
		outline_line.scale = Vector2.ONE * base_visual_scale
	if eye_polygon:
		eye_polygon.scale = Vector2.ONE * base_visual_scale

func _physics_process(delta: float) -> void:
	if is_dead or path_curve == null or path_length <= 0.0:
		return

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
	if body_polygon:
		body_polygon.rotation = heading
	if outline_line:
		outline_line.rotation = heading
	if eye_polygon:
		eye_polygon.rotation = heading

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
	if not body_polygon:
		return
	if slow_factor > 0.0:
		body_polygon.modulate = Color(0.62, 0.9, 1.0, 1.0)
	else:
		body_polygon.modulate = Color.WHITE

func take_damage(amount: float) -> void:
	if is_dead or amount <= 0.0:
		return

	health -= amount
	if health_bar:
		health_bar.value = maxf(health, 0.0)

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

func _reach_end() -> void:
	if is_dead:
		return
	is_dead = true
	remove_from_group("enemies")
	set_deferred("collision_layer", 0)
	set_deferred("collision_mask", 0)
	emit_signal("reached_end")
	queue_free()

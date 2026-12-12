extends Area2D

@export var speed := 450.0
@export var damage := 25.0
@export var homing_strength := 8.0
@export var bullet_color := Color(0.22, 0.74, 0.97, 1.0)
@export var slow_factor := 0.0
@export var slow_duration := 0.0
@export var splash_radius := 0.0
@export var max_lifetime := 4.0

var tower_type := "basic"
var target: Node2D = null
var initial_direction := Vector2.RIGHT
var velocity := Vector2.ZERO
var has_hit := false
var lifetime_elapsed := 0.0

const PLAYFIELD_BOUNDS := Rect2(-200.0, -200.0, 1200.0, 1000.0)

@onready var sprite: Polygon2D = $Sprite2D
@onready var projectile_sprite: Sprite2D = get_node_or_null("ProjectileSprite")
@onready var glow_halo: Sprite2D = get_node_or_null("GlowHalo")
@onready var trail_particles: CPUParticles2D = get_node_or_null("TrailParticles")
@onready var explosion_particles: CPUParticles2D = get_node_or_null("ExplosionParticles")

func _ready() -> void:
	body_entered.connect(_on_body_entered)

	_apply_projectile_theme()

	var dir := initial_direction
	if target and is_instance_valid(target) and not target.get("is_dead"):
		var delta_pos := target.global_position - global_position
		if delta_pos.length_squared() > 0.0001:
			dir = delta_pos.normalized()

	if dir.length_squared() <= 0.0001:
		dir = Vector2.RIGHT.rotated(rotation)

	velocity = dir.normalized() * speed
	rotation = velocity.angle()

func _apply_projectile_theme() -> void:
	var primary_col := bullet_color
	var trail_ramp := Gradient.new()
	var exp_ramp := Gradient.new()

	match tower_type:
		"rapid":
			primary_col = Color(0.984, 0.749, 0.141, 1.0) # #FBBF24 molten amber
			trail_ramp.offsets = PackedFloat32Array([0.0, 0.42, 1.0])
			trail_ramp.colors = PackedColorArray([
				Color(1.0, 0.97, 0.82, 0.9),
				Color(0.984, 0.749, 0.141, 0.65),
				Color(0.976, 0.451, 0.086, 0.0)
			])
			exp_ramp.offsets = PackedFloat32Array([0.0, 0.35, 0.78, 1.0])
			exp_ramp.colors = PackedColorArray([
				Color(1.0, 0.98, 0.88, 1.0),
				Color(0.984, 0.749, 0.141, 0.88),
				Color(0.976, 0.451, 0.086, 0.38),
				Color(0.85, 0.25, 0.05, 0.0)
			])
		"slow":
			primary_col = Color(0.404, 0.910, 0.976, 1.0) # #67E8F9 / #A78BFA aurora ice
			trail_ramp.offsets = PackedFloat32Array([0.0, 0.4, 0.75, 1.0])
			trail_ramp.colors = PackedColorArray([
				Color(0.92, 0.99, 1.0, 0.9),
				Color(0.404, 0.910, 0.976, 0.7),
				Color(0.655, 0.545, 0.980, 0.4),
				Color(0.45, 0.35, 0.92, 0.0)
			])
			exp_ramp.offsets = PackedFloat32Array([0.0, 0.32, 0.72, 1.0])
			exp_ramp.colors = PackedColorArray([
				Color(0.94, 0.99, 1.0, 1.0),
				Color(0.404, 0.910, 0.976, 0.88),
				Color(0.655, 0.545, 0.980, 0.48),
				Color(0.38, 0.28, 0.85, 0.0)
			])
		_:
			primary_col = Color(0.220, 0.741, 0.973, 1.0) # #38BDF8 electric cyan
			trail_ramp.offsets = PackedFloat32Array([0.0, 0.42, 1.0])
			trail_ramp.colors = PackedColorArray([
				Color(0.88, 0.97, 1.0, 0.9),
				Color(0.220, 0.741, 0.973, 0.68),
				Color(0.008, 0.518, 0.780, 0.0)
			])
			exp_ramp.offsets = PackedFloat32Array([0.0, 0.32, 0.75, 1.0])
			exp_ramp.colors = PackedColorArray([
				Color(0.94, 0.99, 1.0, 1.0),
				Color(0.220, 0.741, 0.973, 0.88),
				Color(0.02, 0.45, 0.78, 0.4),
				Color(0.01, 0.3, 0.65, 0.0)
			])

	if projectile_sprite:
		projectile_sprite.texture = TowerArtFactory.get_bullet_texture(tower_type)
		projectile_sprite.scale = Vector2(0.25, 0.25)
	if sprite:
		sprite.color = primary_col
	if glow_halo:
		glow_halo.modulate = Color(primary_col.r, primary_col.g, primary_col.b, 0.45)
		match tower_type:
			"rapid":
				glow_halo.scale = Vector2(0.64, 0.26)
			"slow":
				glow_halo.scale = Vector2(0.48, 0.48)
			_:
				glow_halo.scale = Vector2(0.62, 0.38)
	if trail_particles:
		trail_particles.color_ramp = trail_ramp
	if explosion_particles:
		explosion_particles.color_ramp = exp_ramp
		if splash_radius > 0.0:
			explosion_particles.amount = 22
			explosion_particles.initial_velocity_max = 200.0
			explosion_particles.scale_amount_max = 0.65

func _physics_process(delta: float) -> void:
	if has_hit:
		return

	lifetime_elapsed += delta
	if lifetime_elapsed >= max_lifetime:
		queue_free()
		return

	if target and is_instance_valid(target) and not target.get("is_dead"):
		var delta_pos := target.global_position - global_position
		if delta_pos.length_squared() > 0.0001:
			var dir := delta_pos.normalized()
			var blended := velocity.lerp(dir * speed, minf(1.0, homing_strength * delta))
			if blended.length_squared() > 0.0001:
				velocity = blended.normalized() * speed
			else:
				velocity = dir * speed
			rotation = velocity.angle()
	else:
		# 目标已阵亡或失效：维持非零匀速直线飞行直到命中其他敌人或超时/出界
		if velocity.length_squared() <= 0.0001:
			velocity = Vector2.RIGHT.rotated(rotation) * speed
		else:
			velocity = velocity.normalized() * speed

	if tower_type == "slow" and projectile_sprite:
		projectile_sprite.rotation = fmod(projectile_sprite.rotation + delta * 6.5, TAU)

	global_position += velocity * delta

	if not PLAYFIELD_BOUNDS.has_point(global_position):
		queue_free()

func _on_body_entered(body: Node) -> void:
	if has_hit:
		return
	if not body or not is_instance_valid(body) or not body.is_in_group("enemies"):
		return
	if body.get("is_dead"):
		return

	has_hit = true
	set_deferred("monitoring", false)
	set_deferred("monitorable", false)

	if splash_radius > 0.0:
		_apply_splash_hit(body)
	else:
		_apply_single_hit(body)

	_spawn_explosion_particles()
	queue_free()

func _apply_single_hit(enemy: Node) -> void:
	if not is_instance_valid(enemy) or enemy.get("is_dead"):
		return
	if slow_factor > 0.0 and enemy.has_method("apply_slow"):
		enemy.apply_slow(slow_factor, slow_duration)
	if enemy.has_method("take_damage"):
		enemy.take_damage(damage)

func _apply_splash_hit(primary_target: Node) -> void:
	var radius_sq := splash_radius * splash_radius
	var tree := get_tree()
	if not tree:
		_apply_single_hit(primary_target)
		return
	var enemies := tree.get_nodes_in_group("enemies")
	var hit_primary := false
	for enemy in enemies:
		if not is_instance_valid(enemy) or enemy.get("is_dead"):
			continue
		if enemy == primary_target or global_position.distance_squared_to(enemy.global_position) <= radius_sq:
			if enemy == primary_target:
				hit_primary = true
			_apply_single_hit(enemy)
	if not hit_primary:
		_apply_single_hit(primary_target)

func _spawn_explosion_particles() -> void:
	var explosion = get_node_or_null("ExplosionParticles")
	var parent_node = get_parent()
	if not explosion or not parent_node:
		return
	explosion.reparent(parent_node)
	explosion.global_position = global_position
	explosion.restart()
	explosion.emitting = true
	var exp_ref: WeakRef = weakref(explosion)
	if explosion.has_signal("finished"):
		explosion.finished.connect(func():
			var node = exp_ref.get_ref()
			if node and is_instance_valid(node):
				node.queue_free()
		)
	var tree := get_tree()
	if tree:
		tree.create_timer(explosion.lifetime + 0.5).timeout.connect(func():
			var node = exp_ref.get_ref()
			if node and is_instance_valid(node):
				node.queue_free()
		)

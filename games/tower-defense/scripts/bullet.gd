extends Area2D

@export var speed := 450.0
@export var damage := 25.0
@export var homing_strength := 8.0
@export var bullet_color := Color(1, 1, 0, 1)
@export var slow_factor := 0.0
@export var slow_duration := 0.0
@export var splash_radius := 0.0
@export var max_lifetime := 4.0

var target: Node2D = null
var initial_direction := Vector2.RIGHT
var velocity := Vector2.ZERO
var has_hit := false
var lifetime_elapsed := 0.0

const PLAYFIELD_BOUNDS := Rect2(-200.0, -200.0, 1200.0, 1000.0)

@onready var sprite: Polygon2D = $Sprite2D

func _ready() -> void:
	body_entered.connect(_on_body_entered)

	if sprite:
		sprite.color = bullet_color

	var dir := initial_direction
	if target and is_instance_valid(target) and not target.get("is_dead"):
		var delta_pos := target.global_position - global_position
		if delta_pos.length_squared() > 0.0001:
			dir = delta_pos.normalized()

	if dir.length_squared() <= 0.0001:
		dir = Vector2.RIGHT.rotated(rotation)

	velocity = dir.normalized() * speed
	rotation = velocity.angle()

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
	if explosion.has_signal("finished"):
		explosion.finished.connect(func():
			if is_instance_valid(explosion):
				explosion.queue_free()
		)
	var tree := get_tree()
	if tree:
		tree.create_timer(explosion.lifetime + 0.5).timeout.connect(func():
			if is_instance_valid(explosion):
				explosion.queue_free()
		)

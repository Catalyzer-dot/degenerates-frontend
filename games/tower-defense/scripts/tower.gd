extends Node2D

signal tower_selected(tower)

const BULLET = preload("res://scenes/bullet.tscn")
const SELL_REFUND_RATIO := 0.7

@export var attack_range := 200.0
@export var attack_speed := 1.0
@export var damage := 25.0
@export var bullet_speed := 450.0
@export var tower_color := Color(0.5, 0.5, 0.6, 1)
@export var bullet_color := Color(1, 1, 0, 1)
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

func get_sell_refund() -> int:
	return int(floor(float(total_invested) * SELL_REFUND_RATIO))

func set_selected(selected: bool) -> void:
	is_selected = selected
	_update_range_indicator()

func _sync_range() -> void:
	var collision_shape: CollisionShape2D = detection_area.get_node_or_null("CollisionShape2D")
	if collision_shape and collision_shape.shape is CircleShape2D:
		(collision_shape.shape as CircleShape2D).radius = attack_range
	if range_indicator:
		range_indicator.scale = Vector2.ONE * (attack_range / 50.0)

func _apply_visuals() -> void:
	if turret_sprite:
		turret_sprite.color = tower_color.lightened((level - 1) * 0.08)
		var scale_boost := 1.0 + (level - 1) * 0.08
		turret_sprite.scale = Vector2.ONE * scale_boost
	if base:
		base.color = tower_color.darkened(0.32)
	if level_badge:
		var pips := level_badge.get_children()
		for i in range(pips.size()):
			pips[i].visible = i < level

func _update_range_indicator() -> void:
	if not range_indicator:
		return
	range_indicator.visible = is_hovered or is_selected
	if is_selected:
		range_indicator.color = Color(0.3, 0.92, 0.82, 0.22)
	else:
		range_indicator.color = Color(0.2, 0.8, 0.35, 0.14)

func _process(delta: float) -> void:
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
		turret.rotation = direction.angle()
		if can_attack:
			shoot()
			can_attack = false
			attack_timer = 0.0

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
	bullet.bullet_color = bullet_color
	bullet.slow_factor = slow_factor
	bullet.slow_duration = slow_duration
	bullet.splash_radius = splash_radius

	var scene_root := get_tree().current_scene
	if scene_root:
		scene_root.add_child(bullet)
	elif get_parent():
		get_parent().add_child(bullet)

	var muzzle_flash = get_node_or_null("Turret/Muzzle/MuzzleFlash")
	if muzzle_flash:
		muzzle_flash.restart()
		muzzle_flash.emitting = true

func _on_mouse_entered() -> void:
	is_hovered = true
	_update_range_indicator()

func _on_mouse_exited() -> void:
	is_hovered = false
	_update_range_indicator()

func _on_click_area_input_event(_viewport, event, _shape_idx) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		emit_signal("tower_selected", self)
		get_viewport().set_input_as_handled()

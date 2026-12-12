extends Node2D

signal tower_selected(tower)

const BULLET = preload("res://scenes/bullet.tscn")
const SELL_REFUND_RATIO := 0.7

const SPRITE_SCALE := Vector2(0.25, 0.25)
const RAPID_BARREL_OFFSET_Y := 4.4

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

# Mechanical animation state (visual-only, zero gameplay impact)
var recoil_offset := 0.0
var rapid_recoil_left := 0.0
var rapid_recoil_right := 0.0
var rapid_barrel_index := 0
var muzzle_flash_timer := 0.0
var slow_fire_pulse := 0.0
var pulse_phase := 0.0

@onready var range_indicator: Polygon2D = $RangeIndicator
@onready var base: Polygon2D = $Base
@onready var base_sprite: Sprite2D = $BaseSprite
@onready var upgrade_ring_sprite: Sprite2D = $UpgradeRingSprite
@onready var upgrade_ring_glow: Sprite2D = $UpgradeRingGlow

@onready var turret: Node2D = $Turret
@onready var turret_sprite: Polygon2D = $Turret/TurretSprite
@onready var barrel_rig: Node2D = $Turret/BarrelRig
@onready var barrel_sprite: Sprite2D = $Turret/BarrelRig/BarrelSprite
@onready var barrel_left: Sprite2D = $Turret/BarrelLeft
@onready var barrel_right: Sprite2D = $Turret/BarrelRight
@onready var turret_head_sprite: Sprite2D = $Turret/TurretHeadSprite
@onready var muzzle: Marker2D = $Turret/Muzzle
@onready var muzzle_flash_sprite: Sprite2D = $Turret/Muzzle/MuzzleFlashSprite

@onready var slow_assembly: Node2D = $SlowAssembly
@onready var slow_outer_ring: Sprite2D = $SlowAssembly/OuterRingSprite
@onready var slow_inner_ring: Sprite2D = $SlowAssembly/InnerRingSprite
@onready var slow_core_crystal: Sprite2D = $SlowAssembly/CoreCrystalSprite
@onready var slow_pulse_ring: Sprite2D = $SlowAssembly/PulseRingSprite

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
			return Color(0.878, 0.949, 0.996, 1.0) # #E0F2FE

func _get_muzzle_reach() -> float:
	match tower_type:
		"rapid":
			return 24.0 + float(level - 1) * 1.8
		"slow":
			return 0.0
		_:
			return 25.0 + float(level - 1) * 2.0

func _configure_muzzle_particles() -> void:
	var muzzle_flash = get_node_or_null("Turret/Muzzle/MuzzleFlash") as CPUParticles2D
	if not muzzle_flash:
		return
	var ramp := Gradient.new()
	match tower_type:
		"rapid":
			ramp.offsets = PackedFloat32Array([0.0, 0.42, 1.0])
			ramp.colors = PackedColorArray([
				Color(1.0, 0.98, 0.86, 1.0),
				Color(0.984, 0.749, 0.141, 0.88),
				Color(0.976, 0.451, 0.086, 0.0)
			])
			muzzle_flash.amount = 5
		"slow":
			ramp.offsets = PackedFloat32Array([0.0, 0.38, 0.75, 1.0])
			ramp.colors = PackedColorArray([
				Color(0.94, 0.99, 1.0, 1.0),
				Color(0.404, 0.910, 0.976, 0.85),
				Color(0.655, 0.545, 0.980, 0.48),
				Color(0.45, 0.35, 0.92, 0.0)
			])
			muzzle_flash.amount = 7
		_:
			ramp.offsets = PackedFloat32Array([0.0, 0.38, 1.0])
			ramp.colors = PackedColorArray([
				Color(0.94, 0.99, 1.0, 1.0),
				Color(0.220, 0.741, 0.973, 0.88),
				Color(0.008, 0.518, 0.780, 0.0)
			])
			muzzle_flash.amount = 6
	muzzle_flash.color_ramp = ramp

func _apply_visuals() -> void:
	var accent := _get_accent_color()
	var secondary := _get_secondary_accent()
	var lv := clampi(level, 1, 3)

	# Layer 0: Fixed matte obsidian base + ground contact AO shadow
	if base_sprite:
		base_sprite.texture = TowerArtFactory.get_base_texture(tower_type)
		base_sprite.scale = SPRITE_SCALE

	# Layer 1: Restrained geometric Lv.2 segmented arc / Lv.3 double concentric ring
	if upgrade_ring_sprite:
		if lv >= 2:
			var ring_tex := TowerArtFactory.get_upgrade_ring_texture(tower_type, lv)
			upgrade_ring_sprite.texture = ring_tex
			upgrade_ring_sprite.scale = SPRITE_SCALE
			upgrade_ring_sprite.visible = true
			if upgrade_ring_glow:
				upgrade_ring_glow.texture = ring_tex
				upgrade_ring_glow.scale = SPRITE_SCALE
				upgrade_ring_glow.visible = (lv >= 3)
		else:
			upgrade_ring_sprite.visible = false
			if upgrade_ring_glow:
				upgrade_ring_glow.visible = false

	# Layer 2 & 3: Distinct mechanical architecture per tower class
	var is_slow := (tower_type == "slow")
	var is_rapid := (tower_type == "rapid")

	if slow_assembly:
		slow_assembly.visible = is_slow
	if turret:
		turret.visible = not is_slow

	if is_slow:
		if slow_outer_ring:
			slow_outer_ring.texture = TowerArtFactory.get_slow_outer_ring_texture(lv)
			slow_outer_ring.scale = SPRITE_SCALE
		if slow_inner_ring:
			slow_inner_ring.texture = TowerArtFactory.get_slow_inner_ring_texture(lv)
			slow_inner_ring.scale = SPRITE_SCALE
		if slow_core_crystal:
			slow_core_crystal.texture = TowerArtFactory.get_slow_core_texture(lv)
			slow_core_crystal.scale = SPRITE_SCALE
		if slow_pulse_ring:
			slow_pulse_ring.texture = TowerArtFactory.get_flash_texture("slow")
			slow_pulse_ring.visible = false
		if muzzle:
			muzzle.position = Vector2.ZERO
	else:
		if turret_head_sprite:
			turret_head_sprite.texture = TowerArtFactory.get_turret_texture(tower_type, lv)
			turret_head_sprite.scale = SPRITE_SCALE
		if barrel_rig:
			barrel_rig.visible = not is_rapid
		if barrel_sprite and not is_rapid:
			barrel_sprite.texture = TowerArtFactory.get_barrel_texture("basic", lv)
			barrel_sprite.scale = SPRITE_SCALE
		if barrel_left and barrel_right:
			barrel_left.visible = is_rapid
			barrel_right.visible = is_rapid
			if is_rapid:
				var needle_tex := TowerArtFactory.get_barrel_texture("rapid", lv)
				barrel_left.texture = needle_tex
				barrel_right.texture = needle_tex
				barrel_left.scale = SPRITE_SCALE
				barrel_right.scale = SPRITE_SCALE
				barrel_left.position = Vector2(-rapid_recoil_left, -RAPID_BARREL_OFFSET_Y)
				barrel_right.position = Vector2(-rapid_recoil_right, RAPID_BARREL_OFFSET_Y)
		if muzzle:
			muzzle.position = Vector2(_get_muzzle_reach(), 0.0)
		if muzzle_flash_sprite:
			muzzle_flash_sprite.texture = TowerArtFactory.get_flash_texture(tower_type)
			muzzle_flash_sprite.visible = false

	_configure_muzzle_particles()

	# Centered minimalist geometric level pips
	if level_badge:
		var pips := level_badge.get_children()
		var offsets := _get_pip_offsets(lv)
		var pip_color := secondary if lv >= 3 else accent
		for i in range(pips.size()):
			var active := i < lv
			pips[i].visible = active
			if active:
				pips[i].position = Vector2(offsets[i], 0.0)
				if pips[i] is Polygon2D:
					(pips[i] as Polygon2D).color = pip_color

	queue_redraw()

func _get_pip_offsets(lv: int) -> Array[float]:
	match lv:
		1:
			return [0.0]
		2:
			return [-4.0, 4.0]
		_:
			return [-6.5, 0.0, 6.5]

func _update_range_indicator() -> void:
	if range_indicator:
		range_indicator.visible = is_hovered or is_selected
		if is_selected:
			range_indicator.color = Color(0.22, 0.74, 0.97, 0.075)
		else:
			range_indicator.color = Color(0.18, 0.83, 0.75, 0.055)

func _process(delta: float) -> void:
	pulse_phase = fmod(pulse_phase + delta * 2.4, TAU)

	# 1. Layer 1 upgrade ring subtle orbital motion
	if upgrade_ring_sprite and upgrade_ring_sprite.visible:
		var ring_speed := -0.30 if level >= 3 else 0.24
		upgrade_ring_sprite.rotation = fmod(upgrade_ring_sprite.rotation + delta * ring_speed, TAU)
		if upgrade_ring_glow and upgrade_ring_glow.visible:
			upgrade_ring_glow.rotation = upgrade_ring_sprite.rotation
			upgrade_ring_glow.modulate.a = 0.26 + 0.14 * (0.5 + 0.5 * sin(pulse_phase * 1.15))

	# 2. Independent barrel recoil & geometric firing flash recovery
	if tower_type == "slow":
		_update_slow_animation(delta)
	elif tower_type == "rapid":
		if rapid_recoil_left > 0.001:
			rapid_recoil_left = maxf(0.0, rapid_recoil_left - delta * 36.0)
			if barrel_left:
				barrel_left.position.x = -rapid_recoil_left
		if rapid_recoil_right > 0.001:
			rapid_recoil_right = maxf(0.0, rapid_recoil_right - delta * 36.0)
			if barrel_right:
				barrel_right.position.x = -rapid_recoil_right
		recoil_offset = maxf(rapid_recoil_left, rapid_recoil_right)
	else:
		if recoil_offset > 0.001:
			recoil_offset = maxf(0.0, recoil_offset - delta * 32.0)
			if barrel_rig:
				barrel_rig.position.x = -recoil_offset

	if muzzle_flash_timer > 0.0:
		muzzle_flash_timer = maxf(0.0, muzzle_flash_timer - delta)
		if muzzle_flash_sprite:
			if muzzle_flash_timer <= 0.0:
				muzzle_flash_sprite.visible = false
			else:
				var t := muzzle_flash_timer / 0.085
				muzzle_flash_sprite.modulate.a = t
				muzzle_flash_sprite.scale = SPRITE_SCALE * (0.85 + 0.35 * t)

	# 3. 冷却计时独立于是否有目标，空闲时充能完毕，首怪进圈瞬发开火
	if not can_attack:
		attack_timer += delta
		var cooldown := 1.0 / maxf(attack_speed, 0.01)
		if attack_timer >= cooldown:
			can_attack = true
			attack_timer = 0.0

	current_target = find_first_target()
	if current_target:
		if turret and tower_type != "slow":
			var direction := (current_target.global_position - turret.global_position).normalized()
			var target_angle := direction.angle()
			turret.rotation = lerp_angle(turret.rotation, target_angle, minf(1.0, delta * 18.0))
		if can_attack:
			if turret and tower_type != "slow":
				var fire_dir := (current_target.global_position - turret.global_position).normalized()
				turret.rotation = fire_dir.angle()
			shoot()
			can_attack = false
			attack_timer = 0.0

func _update_slow_animation(delta: float) -> void:
	var pulse_boost := 1.0 + slow_fire_pulse * 1.8
	if slow_outer_ring:
		slow_outer_ring.rotation = fmod(slow_outer_ring.rotation - delta * 0.62 * pulse_boost, TAU)
		var ring_scale := 1.0 - 0.12 * sin(slow_fire_pulse * PI)
		slow_outer_ring.scale = SPRITE_SCALE * ring_scale
	if slow_inner_ring:
		slow_inner_ring.rotation = fmod(slow_inner_ring.rotation + delta * 1.15 * pulse_boost, TAU)
	if slow_core_crystal:
		var breathe := 1.0 + 0.03 * sin(pulse_phase * 1.2) + 0.16 * slow_fire_pulse
		slow_core_crystal.scale = SPRITE_SCALE * breathe
	if slow_fire_pulse > 0.0:
		slow_fire_pulse = maxf(0.0, slow_fire_pulse - delta * 4.2)
		if slow_pulse_ring:
			if slow_fire_pulse <= 0.0:
				slow_pulse_ring.visible = false
			else:
				var progress := 1.0 - slow_fire_pulse
				slow_pulse_ring.scale = SPRITE_SCALE * (0.9 + progress * 1.45)
				slow_pulse_ring.modulate.a = slow_fire_pulse * 0.88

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

	var spawn_pos := global_position
	if tower_type == "slow":
		spawn_pos = global_position
	elif tower_type == "rapid" and muzzle:
		var lateral_y := -RAPID_BARREL_OFFSET_Y if rapid_barrel_index == 0 else RAPID_BARREL_OFFSET_Y
		muzzle.position = Vector2(_get_muzzle_reach(), lateral_y)
		spawn_pos = muzzle.global_position
	elif muzzle:
		muzzle.position = Vector2(_get_muzzle_reach(), 0.0)
		spawn_pos = muzzle.global_position

	var bullet = BULLET.instantiate()
	bullet.global_position = spawn_pos
	bullet.target = current_target
	var aim_dir := (current_target.global_position - spawn_pos)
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

	# 分体机械后坐 / 棱镜聚能脉动反馈（纯视觉，零物理影响）
	if tower_type == "slow":
		slow_fire_pulse = 1.0
		if slow_pulse_ring:
			slow_pulse_ring.visible = true
			slow_pulse_ring.scale = SPRITE_SCALE * 0.9
			slow_pulse_ring.modulate.a = 0.88
	elif tower_type == "rapid":
		if rapid_barrel_index == 0:
			rapid_recoil_left = 4.4
			if barrel_left:
				barrel_left.position.x = -rapid_recoil_left
		else:
			rapid_recoil_right = 4.4
			if barrel_right:
				barrel_right.position.x = -rapid_recoil_right
		rapid_barrel_index = 1 - rapid_barrel_index
		recoil_offset = 4.4
		_trigger_muzzle_flash()
	else:
		recoil_offset = 5.5
		if barrel_rig:
			barrel_rig.position.x = -recoil_offset
		_trigger_muzzle_flash()

func _trigger_muzzle_flash() -> void:
	muzzle_flash_timer = 0.085
	if muzzle_flash_sprite:
		muzzle_flash_sprite.visible = true
		muzzle_flash_sprite.modulate.a = 1.0
		muzzle_flash_sprite.scale = SPRITE_SCALE * 1.15
	var muzzle_flash = get_node_or_null("Turret/Muzzle/MuzzleFlash")
	if muzzle_flash:
		muzzle_flash.restart()
		muzzle_flash.emitting = true

func _draw() -> void:
	var accent := _get_accent_color()

	# Crisp dashed tactical range ring on hover / selection
	if is_hovered or is_selected:
		var ring_color := Color(0.22, 0.74, 0.97, 0.78) if is_selected else Color(0.18, 0.83, 0.75, 0.56)
		_draw_dashed_circle(Vector2.ZERO, attack_range, ring_color, 1.6 if is_selected else 1.3, 48, 0.56)
		for i in range(4):
			var a := float(i) * PI * 0.5
			var p1 := Vector2(cos(a), sin(a)) * (attack_range - 5.0)
			var p2 := Vector2(cos(a), sin(a)) * (attack_range + 4.0)
			draw_line(p1, p2, ring_color, 1.6, true)

	# Minimalist crisp selection halo ring
	if is_selected:
		draw_arc(Vector2.ZERO, 27.5, 0.0, TAU, 40, Color(accent.r, accent.g, accent.b, 0.78), 1.5, true)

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

extends Node2D

const ENEMY = preload("res://scenes/enemy.tscn")
const TOWER = preload("res://scenes/tower.tscn")

enum WaveState { IDLE, SPAWNING, ACTIVE, CLEARED, VICTORY, GAME_OVER }

const MAX_WAVES := 10
const INITIAL_MONEY := 120
const INITIAL_LIVES := 20
const WAVE_CLEAR_BONUS := 25
const SELL_REFUND_RATIO := 0.7

const TOWER_DEFS := {
	"basic": {
		"name": "重炮塔",
		"role": "远程重炮",
		"hotkey": "A",
		"bullet_speed": 450.0,
		"tower_color": Color(0.22, 0.74, 0.97, 1.0),
		"bullet_color": Color(0.22, 0.74, 0.97, 1.0),
		"levels": [
			{"cost": 50, "damage": 25.0, "attack_speed": 1.0, "attack_range": 200.0, "slow_factor": 0.0, "slow_duration": 0.0, "splash_radius": 0.0},
			{"cost": 60, "damage": 42.0, "attack_speed": 1.15, "attack_range": 220.0, "slow_factor": 0.0, "slow_duration": 0.0, "splash_radius": 0.0},
			{"cost": 90, "damage": 65.0, "attack_speed": 1.3, "attack_range": 240.0, "slow_factor": 0.0, "slow_duration": 0.0, "splash_radius": 0.0}
		]
	},
	"rapid": {
		"name": "速射塔",
		"role": "高频速射",
		"hotkey": "S",
		"bullet_speed": 580.0,
		"tower_color": Color(0.984, 0.749, 0.141, 1.0),
		"bullet_color": Color(0.984, 0.749, 0.141, 1.0),
		"levels": [
			{"cost": 85, "damage": 18.0, "attack_speed": 2.2, "attack_range": 175.0, "slow_factor": 0.0, "slow_duration": 0.0, "splash_radius": 0.0},
			{"cost": 85, "damage": 26.0, "attack_speed": 2.7, "attack_range": 190.0, "slow_factor": 0.0, "slow_duration": 0.0, "splash_radius": 0.0},
			{"cost": 130, "damage": 36.0, "attack_speed": 3.2, "attack_range": 205.0, "slow_factor": 0.0, "slow_duration": 0.0, "splash_radius": 0.0}
		]
	},
	"slow": {
		"name": "减速塔",
		"role": "战术控场",
		"hotkey": "D",
		"bullet_speed": 500.0,
		"tower_color": Color(0.655, 0.545, 0.980, 1.0),
		"bullet_color": Color(0.404, 0.910, 0.976, 1.0),
		"levels": [
			{"cost": 75, "damage": 10.0, "attack_speed": 1.2, "attack_range": 185.0, "slow_factor": 0.35, "slow_duration": 2.0, "splash_radius": 0.0},
			{"cost": 75, "damage": 18.0, "attack_speed": 1.35, "attack_range": 195.0, "slow_factor": 0.45, "slow_duration": 2.0, "splash_radius": 0.0},
			{"cost": 110, "damage": 28.0, "attack_speed": 1.5, "attack_range": 210.0, "slow_factor": 0.55, "slow_duration": 2.0, "splash_radius": 60.0}
		]
	}
}

const WAVE_CONFIGS := [
	{"wave": 1, "count": 8, "hp": 75.0, "speed": 95.0, "interval": 1.90, "reward": 12, "scale": 1.0, "color": Color(0.957, 0.247, 0.369, 1.0)},
	{"wave": 2, "count": 10, "hp": 105.0, "speed": 100.0, "interval": 1.60, "reward": 13, "scale": 1.0, "color": Color(0.984, 0.380, 0.280, 1.0)},
	{"wave": 3, "count": 12, "hp": 130.0, "speed": 110.0, "interval": 1.45, "reward": 14, "scale": 1.0, "color": Color(0.980, 0.455, 0.240, 1.0)},
	{"wave": 4, "count": 14, "hp": 165.0, "speed": 115.0, "interval": 1.35, "reward": 15, "scale": 1.05, "color": Color(0.957, 0.280, 0.480, 1.0)},
	{"wave": 5, "count": 12, "hp": 240.0, "speed": 90.0, "interval": 1.50, "reward": 20, "scale": 1.25, "color": Color(0.680, 0.320, 0.940, 1.0)},
	{"wave": 6, "count": 18, "hp": 190.0, "speed": 130.0, "interval": 1.15, "reward": 16, "scale": 0.9, "color": Color(0.984, 0.700, 0.180, 1.0)},
	{"wave": 7, "count": 18, "hp": 260.0, "speed": 120.0, "interval": 1.10, "reward": 18, "scale": 1.08, "color": Color(0.920, 0.260, 0.520, 1.0)},
	{"wave": 8, "count": 20, "hp": 320.0, "speed": 125.0, "interval": 1.00, "reward": 20, "scale": 1.12, "color": Color(0.840, 0.240, 0.680, 1.0)},
	{"wave": 9, "count": 22, "hp": 390.0, "speed": 130.0, "interval": 0.95, "reward": 22, "scale": 1.15, "color": Color(0.980, 0.220, 0.360, 1.0)},
	{"wave": 10, "count": 14, "hp": 560.0, "speed": 110.0, "interval": 1.10, "reward": 30, "scale": 1.35, "color": Color(1.0, 0.780, 0.220, 1.0)}
]

var money: int = INITIAL_MONEY
var lives: int = INITIAL_LIVES
var current_wave: int = 0
var waves_cleared: int = 0
var kill_score: int = 0

var wave_state: int = WaveState.IDLE
var alive_enemies: int = 0
var enemies_spawned: int = 0
var enemies_to_spawn: int = 0
var spawn_interval: float = 1.9
var spawn_timer: float = 0.0
var is_fast_forward: bool = false
var is_user_paused: bool = false

var selected_tower_type: String = ""
var selected_tower: Node2D = null
var hovered_slot: Node = null

var shake_timer: float = 0.0
var shake_duration: float = 0.25
var shake_amplitude: float = 4.0

@onready var camera: Camera2D = $Camera2D
@onready var spawn_point: Marker2D = $SpawnPoint
@onready var end_point: Marker2D = $EndPoint
@onready var path: Path2D = $Path2D
@onready var path_fx: Node2D = get_node_or_null("PathFX")
@onready var build_preview: Node2D = get_node_or_null("BuildPreview")
@onready var ui = $UI
@onready var tower_container: Node2D = $Towers
@onready var tower_slots: Node2D = $TowerSlots

func _ready() -> void:
	Engine.time_scale = 1.0
	get_tree().paused = false
	TowerArtFactory.prewarm()

	for slot in tower_slots.get_children():
		if slot.has_signal("slot_clicked"):
			slot.slot_clicked.connect(_on_slot_clicked)
		if slot.has_signal("slot_hovered"):
			slot.slot_hovered.connect(_on_slot_hovered)
		if slot.has_signal("slot_unhovered"):
			slot.slot_unhovered.connect(_on_slot_unhovered)

	_refresh_hud()
	ui.update_speed(is_fast_forward)
	if ui and ui.has_method("update_pause_state"):
		ui.update_pause_state(is_user_paused)

func _is_terminal_state() -> bool:
	return wave_state == WaveState.GAME_OVER or wave_state == WaveState.VICTORY

func _unhandled_input(event: InputEvent) -> void:
	if _is_terminal_state():
		return

	if event is InputEventKey and event.pressed and not event.echo:
		match event.keycode:
			KEY_A:
				_on_tower_button_pressed("basic")
				get_viewport().set_input_as_handled()
			KEY_S:
				_on_tower_button_pressed("rapid")
				get_viewport().set_input_as_handled()
			KEY_D:
				_on_tower_button_pressed("slow")
				get_viewport().set_input_as_handled()
			KEY_SPACE:
				on_start_wave_requested()
				get_viewport().set_input_as_handled()
			KEY_F:
				toggle_speed()
				get_viewport().set_input_as_handled()
			KEY_ESCAPE:
				cancel_selection()
				get_viewport().set_input_as_handled()
	elif event is InputEventMouseButton and event.pressed:
		if event.button_index == MOUSE_BUTTON_RIGHT:
			if selected_tower_type != "" or selected_tower != null:
				cancel_selection()
				get_viewport().set_input_as_handled()
		elif event.button_index == MOUSE_BUTTON_LEFT:
			if selected_tower != null:
				deselect_tower()

func _process(delta: float) -> void:
	# Camera2D 衰减微震反馈（纯视觉 Juice）
	if shake_timer > 0.0:
		shake_timer = maxf(0.0, shake_timer - delta)
		if camera:
			if shake_timer <= 0.0:
				camera.offset = Vector2.ZERO
			else:
				var falloff := shake_timer / maxf(shake_duration, 0.001)
				var amp := shake_amplitude * falloff
				camera.offset = Vector2(randf_range(-amp, amp), randf_range(-amp, amp))

	if wave_state != WaveState.SPAWNING:
		return

	spawn_timer += delta
	if spawn_timer >= spawn_interval and enemies_spawned < enemies_to_spawn:
		spawn_enemy()
		spawn_timer = 0.0
		if enemies_spawned >= enemies_to_spawn:
			wave_state = WaveState.ACTIVE
			_refresh_hud()
			_check_wave_cleared()

func get_remaining_wave_enemies() -> int:
	if wave_state == WaveState.SPAWNING or wave_state == WaveState.ACTIVE:
		return alive_enemies + maxi(0, enemies_to_spawn - enemies_spawned)
	return 0

func get_live_score() -> int:
	return kill_score + waves_cleared * 100

func compute_final_score() -> int:
	return kill_score + waves_cleared * 100 + lives * 50 + money * 2

func get_tower_build_cost(tower_type: String) -> int:
	if not TOWER_DEFS.has(tower_type):
		return 0
	return int(TOWER_DEFS[tower_type]["levels"][0]["cost"])

func get_tower_build_range(tower_type: String) -> float:
	if not TOWER_DEFS.has(tower_type):
		return 200.0
	return float(TOWER_DEFS[tower_type]["levels"][0]["attack_range"])

func get_tower_next_level_cfg(tower: Node2D) -> Dictionary:
	if not tower or not is_instance_valid(tower):
		return {}
	if not TOWER_DEFS.has(tower.tower_type):
		return {}
	var levels: Array = TOWER_DEFS[tower.tower_type]["levels"]
	if tower.level >= levels.size():
		return {}
	return levels[tower.level]

func on_start_wave_requested() -> void:
	if _is_terminal_state():
		return

	if wave_state == WaveState.SPAWNING or wave_state == WaveState.ACTIVE:
		ui.show_feedback("当前波次尚未清场，请先消灭剩余 %d 个敌人" % get_remaining_wave_enemies())
		return

	if current_wave >= MAX_WAVES:
		return

	current_wave += 1
	var cfg: Dictionary = WAVE_CONFIGS[current_wave - 1]
	enemies_to_spawn = int(cfg["count"])
	enemies_spawned = 0
	spawn_interval = float(cfg["interval"])
	# 开波立即刷新第 1 个敌人，提升节奏手感
	spawn_timer = spawn_interval
	wave_state = WaveState.SPAWNING
	_refresh_hud()

func spawn_enemy() -> void:
	var cfg: Dictionary = WAVE_CONFIGS[current_wave - 1]
	var enemy = ENEMY.instantiate()
	enemy.setup(
		path.curve,
		path.global_position,
		float(cfg["hp"]),
		float(cfg["speed"]),
		int(cfg["reward"]),
		float(cfg["scale"]),
		cfg["color"]
	)
	enemy.died.connect(_on_enemy_died)
	enemy.reached_end.connect(_on_enemy_reached_end)
	alive_enemies += 1
	enemies_spawned += 1
	add_child(enemy)
	_refresh_hud()

func _on_enemy_died(reward: int) -> void:
	alive_enemies = maxi(0, alive_enemies - 1)
	if _is_terminal_state():
		return

	money += reward
	kill_score += reward * 10
	_refresh_hud()
	_check_wave_cleared()

func _on_enemy_reached_end() -> void:
	alive_enemies = maxi(0, alive_enemies - 1)
	if _is_terminal_state():
		return

	lives = maxi(0, lives - 1)
	play_endpoint_hit_animation()
	trigger_camera_shake(4.0, 0.25)
	if path_fx and path_fx.has_method("trigger_core_hit"):
		path_fx.trigger_core_hit()
	if ui and ui.has_method("trigger_damage_flash"):
		ui.trigger_damage_flash()
	_refresh_hud()

	if lives <= 0:
		_trigger_game_over()
		return

	_check_wave_cleared()

func trigger_camera_shake(amplitude: float = 4.0, duration: float = 0.25) -> void:
	shake_amplitude = amplitude
	shake_duration = duration
	shake_timer = duration

func _check_wave_cleared() -> void:
	if wave_state != WaveState.ACTIVE or alive_enemies > 0:
		return

	waves_cleared = current_wave
	money += WAVE_CLEAR_BONUS

	if current_wave >= MAX_WAVES and lives > 0:
		_trigger_victory()
		return

	wave_state = WaveState.CLEARED
	ui.show_feedback("第 %d/%d 波全清！获得清场奖励 +$%d" % [current_wave, MAX_WAVES, WAVE_CLEAR_BONUS])
	_refresh_hud()

func _trigger_game_over() -> void:
	if _is_terminal_state():
		return
	wave_state = WaveState.GAME_OVER
	cancel_selection()
	shake_timer = 0.0
	if camera:
		camera.offset = Vector2.ZERO
	is_user_paused = false
	is_fast_forward = false
	Engine.time_scale = 1.0
	get_tree().paused = true
	var final_score := compute_final_score()
	_refresh_hud()
	ui.show_game_over(final_score, current_wave, lives, money)
	_post_score_to_host(final_score, false)

func _trigger_victory() -> void:
	if _is_terminal_state():
		return
	wave_state = WaveState.VICTORY
	cancel_selection()
	shake_timer = 0.0
	if camera:
		camera.offset = Vector2.ZERO
	is_user_paused = false
	is_fast_forward = false
	Engine.time_scale = 1.0
	get_tree().paused = true
	var final_score := compute_final_score()
	_refresh_hud()
	ui.show_victory(final_score, current_wave, lives, money)
	_post_score_to_host(final_score, true)

func _post_score_to_host(final_score: int, is_victory: bool) -> void:
	if OS.has_feature("web"):
		var js := "window.parent.postMessage({ type: 'godot-td:score', score: %d, wave: %d, victory: %s }, '*');" % [
			final_score,
			current_wave,
			"true" if is_victory else "false"
		]
		JavaScriptBridge.eval(js)

func toggle_speed() -> void:
	if _is_terminal_state():
		return
	is_fast_forward = not is_fast_forward
	Engine.time_scale = 2.0 if is_fast_forward else 1.0
	ui.update_speed(is_fast_forward)

func toggle_pause() -> void:
	if _is_terminal_state():
		return
	is_user_paused = not is_user_paused
	get_tree().paused = is_user_paused
	if ui and ui.has_method("update_pause_state"):
		ui.update_pause_state(is_user_paused)

func restart_game() -> void:
	is_user_paused = false
	Engine.time_scale = 1.0
	get_tree().paused = false
	get_tree().reload_current_scene()

func play_endpoint_hit_animation() -> void:
	if not end_point:
		return
	var tween := create_tween()
	tween.set_ease(Tween.EASE_OUT)
	tween.set_trans(Tween.TRANS_ELASTIC)
	tween.tween_property(end_point, "scale", Vector2(0.75, 0.75), 0.14)
	tween.tween_property(end_point, "scale", Vector2(1.0, 1.0), 0.26)

func _on_tower_button_pressed(tower_type: String) -> void:
	if _is_terminal_state():
		return
	if not TOWER_DEFS.has(tower_type):
		return

	if selected_tower_type == tower_type:
		cancel_build_mode()
		return

	var cost := get_tower_build_cost(tower_type)
	var tower_name: String = TOWER_DEFS[tower_type]["name"]
	if money < cost:
		ui.show_feedback("金币不足！建造%s需要 $%d（当前 $%d）" % [tower_name, cost, money])
		return

	deselect_tower()
	selected_tower_type = tower_type
	_set_slots_build_highlight(true)
	ui.set_selected_build_type(selected_tower_type)
	_update_build_preview()

func cancel_build_mode() -> void:
	selected_tower_type = ""
	_set_slots_build_highlight(false)
	ui.set_selected_build_type("")
	_update_build_preview()

func deselect_tower() -> void:
	if selected_tower and is_instance_valid(selected_tower):
		selected_tower.set_selected(false)
	selected_tower = null
	ui.hide_tower_inspector()

func cancel_selection() -> void:
	cancel_build_mode()
	deselect_tower()

func _set_slots_build_highlight(active: bool) -> void:
	for slot in tower_slots.get_children():
		if slot.has_method("set_build_highlight"):
			slot.set_build_highlight(active)

func _on_slot_hovered(slot) -> void:
	hovered_slot = slot
	_update_build_preview()

func _on_slot_unhovered(slot) -> void:
	if hovered_slot == slot:
		hovered_slot = null
		_update_build_preview()

func _update_build_preview() -> void:
	if not build_preview or not build_preview.has_method("set_preview"):
		return
	if selected_tower_type == "" or hovered_slot == null or not is_instance_valid(hovered_slot) or hovered_slot.occupied:
		build_preview.set_preview(false)
		return
	var cost := get_tower_build_cost(selected_tower_type)
	var atk_range := get_tower_build_range(selected_tower_type)
	build_preview.set_preview(true, hovered_slot.position, atk_range, money >= cost, selected_tower_type)

func _on_slot_clicked(slot) -> void:
	if _is_terminal_state():
		return

	if slot.occupied:
		if selected_tower_type != "":
			ui.show_feedback("该塔位已被占用，请选择其他空闲塔位")
			return
		if slot.tower_instance and is_instance_valid(slot.tower_instance):
			_on_tower_selected(slot.tower_instance)
		return

	if selected_tower_type == "":
		deselect_tower()
		ui.show_feedback("请先选择下方防御塔 [A/S/D] 再点击塔位建造")
		return

	place_tower_at_slot(slot, selected_tower_type)

func place_tower_at_slot(slot, tower_type: String) -> void:
	var def: Dictionary = TOWER_DEFS[tower_type]
	var lv1: Dictionary = def["levels"][0]
	var cost: int = int(lv1["cost"])

	if money < cost:
		ui.show_feedback("金币不足！建造%s需要 $%d（当前 $%d）" % [def["name"], cost, money])
		cancel_build_mode()
		return

	var tower = TOWER.instantiate()
	tower.position = slot.position
	tower.tower_type = tower_type
	tower.tower_name = def["name"]
	tower.level = 1
	tower.max_level = def["levels"].size()
	tower.total_invested = cost
	tower.slot_ref = slot
	tower.bullet_speed = float(def["bullet_speed"])
	tower.tower_color = def["tower_color"]
	tower.bullet_color = def["bullet_color"]
	tower.apply_level_config(lv1)
	tower.tower_selected.connect(_on_tower_selected)
	tower_container.add_child(tower)

	slot.occupy(tower)
	money -= cost
	cancel_build_mode()
	_refresh_hud()

func _on_tower_selected(tower: Node2D) -> void:
	if _is_terminal_state():
		return
	if not tower or not is_instance_valid(tower):
		return

	cancel_build_mode()
	if selected_tower and is_instance_valid(selected_tower) and selected_tower != tower:
		selected_tower.set_selected(false)

	selected_tower = tower
	selected_tower.set_selected(true)
	_refresh_tower_inspector()

func upgrade_selected_tower() -> void:
	if _is_terminal_state():
		return
	if not selected_tower or not is_instance_valid(selected_tower):
		deselect_tower()
		return

	var next_cfg := get_tower_next_level_cfg(selected_tower)
	if next_cfg.is_empty():
		ui.show_feedback("%s已达最高等级 Lv%d" % [selected_tower.tower_name, selected_tower.max_level])
		return

	var upgrade_cost := int(next_cfg["cost"])
	if money < upgrade_cost:
		ui.show_feedback("金币不足！升级至 Lv%d 需要 $%d（当前 $%d）" % [selected_tower.level + 1, upgrade_cost, money])
		return

	money -= upgrade_cost
	selected_tower.level += 1
	selected_tower.total_invested += upgrade_cost
	selected_tower.apply_level_config(next_cfg)
	ui.show_feedback("%s 升级至 Lv%d！" % [selected_tower.tower_name, selected_tower.level])
	_refresh_hud()

func sell_selected_tower() -> void:
	if _is_terminal_state():
		return
	if not selected_tower or not is_instance_valid(selected_tower):
		deselect_tower()
		return

	var tower_ref := selected_tower
	var refund := int(tower_ref.get_sell_refund())
	var t_name: String = tower_ref.tower_name
	var slot_ref = tower_ref.slot_ref

	deselect_tower()
	if slot_ref and is_instance_valid(slot_ref) and slot_ref.has_method("release"):
		slot_ref.release()
	tower_ref.queue_free()

	money += refund
	ui.show_feedback("已出售%s，返还 +$%d" % [t_name, refund])
	_refresh_hud()

func _refresh_tower_inspector() -> void:
	if selected_tower and is_instance_valid(selected_tower):
		ui.show_tower_inspector(selected_tower, get_tower_next_level_cfg(selected_tower), money)
	else:
		ui.hide_tower_inspector()

func _refresh_hud() -> void:
	if not ui:
		return
	ui.update_money(money)
	ui.update_lives(lives)
	ui.update_score(get_live_score())
	ui.update_wave_state(current_wave, MAX_WAVES, wave_state, get_remaining_wave_enemies())
	ui.update_build_buttons(money, selected_tower_type, _is_terminal_state())
	_refresh_tower_inspector()
	_update_build_preview()

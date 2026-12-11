extends CanvasLayer

@onready var money_label: Label = $TopLeftPanel/VBox/MoneyLabel
@onready var lives_label: Label = $TopLeftPanel/VBox/LivesLabel
@onready var score_label: Label = $TopLeftPanel/VBox/ScoreLabel
@onready var wave_label: Label = $WavePanel/WaveLabel
@onready var speed_button: Button = $TopRightBar/SpeedButton
@onready var feedback_panel: PanelContainer = $FeedbackPanel
@onready var feedback_label: Label = $FeedbackPanel/FeedbackLabel

@onready var tower1_button: Button = $BottomBar/HBox/Tower1Button
@onready var tower2_button: Button = $BottomBar/HBox/Tower2Button
@onready var tower3_button: Button = $BottomBar/HBox/Tower3Button
@onready var start_button: Button = $BottomBar/HBox/StartButton

@onready var inspector_panel: PanelContainer = $TowerInspectorPanel
@onready var inspector_title: Label = $TowerInspectorPanel/HBox/InfoBox/TitleLabel
@onready var inspector_stats: Label = $TowerInspectorPanel/HBox/InfoBox/StatsLabel
@onready var upgrade_button: Button = $TowerInspectorPanel/HBox/UpgradeButton
@onready var sell_button: Button = $TowerInspectorPanel/HBox/SellButton

@onready var game_over_panel: PanelContainer = $GameOverPanel
@onready var game_over_stats: Label = $GameOverPanel/VBox/StatsLabel
@onready var victory_panel: PanelContainer = $VictoryPanel
@onready var victory_stats: Label = $VictoryPanel/VBox/StatsLabel

var feedback_timer := 0.0
var _current_money := 120
var _selected_upgrade_cost := 0
var _selected_tower_maxed := false

func _ready() -> void:
	game_over_panel.visible = false
	victory_panel.visible = false
	inspector_panel.visible = false
	feedback_panel.visible = false

	# 允许禁用状态下点击时弹出友好原因提示（非阻塞 HUD Toast）
	tower1_button.gui_input.connect(_on_build_btn_gui_input.bind("basic", 50, "基础塔"))
	tower2_button.gui_input.connect(_on_build_btn_gui_input.bind("rapid", 85, "快速塔"))
	tower3_button.gui_input.connect(_on_build_btn_gui_input.bind("slow", 75, "减速塔"))
	start_button.gui_input.connect(_on_start_btn_gui_input)
	upgrade_button.gui_input.connect(_on_upgrade_btn_gui_input)

func _process(delta: float) -> void:
	if feedback_timer > 0.0:
		feedback_timer -= delta
		if feedback_timer <= 0.0:
			feedback_timer = 0.0
			feedback_panel.visible = false
			feedback_panel.modulate.a = 1.0
		elif feedback_timer < 0.5:
			feedback_panel.modulate.a = clampf(feedback_timer / 0.5, 0.0, 1.0)

func show_feedback(message: String, duration: float = 2.4) -> void:
	feedback_label.text = message
	feedback_panel.visible = true
	feedback_panel.modulate.a = 1.0
	feedback_timer = duration

func update_money(amount: int) -> void:
	_current_money = amount
	money_label.text = "金币: $%d" % amount

func update_lives(amount: int) -> void:
	lives_label.text = "生命: %d" % amount

func update_score(score: int) -> void:
	score_label.text = "得分: %d" % score

func update_speed(is_fast: bool) -> void:
	speed_button.text = "2x [F]" if is_fast else "1x [F]"

func update_wave_state(current_wave: int, max_waves: int, state: int, remaining_enemies: int) -> void:
	var main = get_parent()
	if state == main.WaveState.IDLE:
		wave_label.text = "波次 0/%d · 准备就绪" % max_waves
		start_button.disabled = false
		start_button.text = "▶ 开始第 1 波"
	elif state == main.WaveState.SPAWNING or state == main.WaveState.ACTIVE:
		wave_label.text = "第 %d/%d 波 · 剩余 %d 敌" % [current_wave, max_waves, remaining_enemies]
		start_button.disabled = true
		start_button.text = "第 %d/%d 波 · 剩余 %d 敌" % [current_wave, max_waves, remaining_enemies]
	elif state == main.WaveState.CLEARED:
		wave_label.text = "第 %d/%d 波已清场" % [current_wave, max_waves]
		start_button.disabled = false
		start_button.text = "▶ 开始第 %d 波" % mini(current_wave + 1, max_waves)
	elif state == main.WaveState.VICTORY:
		wave_label.text = "全 %d 波通关！" % max_waves
		start_button.disabled = true
		start_button.text = "✓ 已通关"
	elif state == main.WaveState.GAME_OVER:
		wave_label.text = "第 %d/%d 波 · 防线失守" % [maxi(1, current_wave), max_waves]
		start_button.disabled = true
		start_button.text = "游戏结束"

func update_build_buttons(money: int, selected_type: String, is_terminal: bool) -> void:
	tower1_button.disabled = is_terminal or money < 50
	tower2_button.disabled = is_terminal or money < 85
	tower3_button.disabled = is_terminal or money < 75
	set_selected_build_type(selected_type)

func set_selected_build_type(selected_type: String) -> void:
	tower1_button.text = ("● [A] 基础塔 $50" if selected_type == "basic" else "[A] 基础塔 $50")
	tower2_button.text = ("● [S] 快速塔 $85" if selected_type == "rapid" else "[S] 快速塔 $85")
	tower3_button.text = ("● [D] 减速塔 $75" if selected_type == "slow" else "[D] 减速塔 $75")

func show_tower_inspector(tower: Node2D, next_cfg: Dictionary, money: int) -> void:
	inspector_panel.visible = true
	var sell_refund := int(tower.get_sell_refund())
	inspector_title.text = "%s Lv%d/%d" % [tower.tower_name, tower.level, tower.max_level]

	var cur_desc := "伤害 %.0f · 攻速 %.2f/s · 射程 %.0f" % [tower.damage, tower.attack_speed, tower.attack_range]
	if tower.slow_factor > 0.0:
		cur_desc += " · 减速 %d%%" % int(round(tower.slow_factor * 100.0))
	if tower.splash_radius > 0.0:
		cur_desc += " · 溅射 %.0f" % tower.splash_radius

	if next_cfg.is_empty():
		_selected_tower_maxed = true
		_selected_upgrade_cost = 0
		inspector_stats.text = cur_desc + "  [已满级]"
		upgrade_button.text = "已满级"
		upgrade_button.disabled = true
	else:
		_selected_tower_maxed = false
		_selected_upgrade_cost = int(next_cfg["cost"])
		var next_desc := "下级: %.0f伤 / %.2f速 / %.0f程" % [
			float(next_cfg["damage"]),
			float(next_cfg["attack_speed"]),
			float(next_cfg["attack_range"])
		]
		if float(next_cfg.get("slow_factor", 0.0)) > 0.0:
			next_desc += " / %d%%减" % int(round(float(next_cfg["slow_factor"]) * 100.0))
		if float(next_cfg.get("splash_radius", 0.0)) > 0.0:
			next_desc += " / 溅射%.0f" % float(next_cfg["splash_radius"])
		inspector_stats.text = cur_desc + "\n" + next_desc
		upgrade_button.text = "升级 $%d" % _selected_upgrade_cost
		upgrade_button.disabled = money < _selected_upgrade_cost

	sell_button.text = "出售 +$%d" % sell_refund

func hide_tower_inspector() -> void:
	inspector_panel.visible = false

func show_game_over(final_score: int, wave: int, lives: int, money: int) -> void:
	inspector_panel.visible = false
	victory_panel.visible = false
	game_over_stats.text = "最终得分: %d\n抵达波次: %d/10  |  剩余生命: %d  |  剩余金币: $%d" % [final_score, wave, lives, money]
	game_over_panel.visible = true

func show_victory(final_score: int, wave: int, lives: int, money: int) -> void:
	inspector_panel.visible = false
	game_over_panel.visible = false
	victory_stats.text = "最终得分: %d\n全波通关: %d/10  |  剩余生命: %d  |  剩余金币: $%d" % [final_score, wave, lives, money]
	victory_panel.visible = true

func _on_build_btn_gui_input(event: InputEvent, _tower_type: String, cost: int, label_name: String) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		var main = get_parent()
		if main._is_terminal_state():
			return
		if _current_money < cost:
			show_feedback("金币不足！建造%s需要 $%d（当前 $%d）" % [label_name, cost, _current_money])

func _on_start_btn_gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if start_button.disabled:
			var main = get_parent()
			if not main._is_terminal_state():
				show_feedback("当前波次尚未清场，请先消灭剩余 %d 个敌人" % main.get_remaining_wave_enemies())

func _on_upgrade_btn_gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if upgrade_button.disabled:
			var main = get_parent()
			if main._is_terminal_state():
				return
			if _selected_tower_maxed:
				show_feedback("该防御塔已达最高等级 Lv3")
			elif _selected_upgrade_cost > _current_money:
				show_feedback("金币不足！升级需要 $%d（当前 $%d）" % [_selected_upgrade_cost, _current_money])

func _on_restart_button_pressed() -> void:
	get_parent().restart_game()

func _on_speed_button_pressed() -> void:
	get_parent().toggle_speed()

func _on_tower1_button_pressed() -> void:
	get_parent()._on_tower_button_pressed("basic")

func _on_tower2_button_pressed() -> void:
	get_parent()._on_tower_button_pressed("rapid")

func _on_tower3_button_pressed() -> void:
	get_parent()._on_tower_button_pressed("slow")

func _on_start_button_pressed() -> void:
	get_parent().on_start_wave_requested()

func _on_upgrade_button_pressed() -> void:
	get_parent().upgrade_selected_tower()

func _on_sell_button_pressed() -> void:
	get_parent().sell_selected_tower()

func _on_close_inspector_button_pressed() -> void:
	get_parent().deselect_tower()

var BattlePrototype = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	var catalog_default = {
		game: "ЧленПипенск",
		version: "1.5",
		language: "ru",
		source: "ЧленПипенск_Мастер_каталог_v1.5.xlsx",
		baseStats: {
			"hp": 24,
			"attack": 7,
			"defense": 4,
			"speed": 6
		},
		rarities: [
			{
				"id": "common",
				"name": "Обычная",
				"dropChance": 50,
				"cooldown": 2
			},
			{
				"id": "uncommon",
				"name": "Необычная",
				"dropChance": 25,
				"cooldown": 2
			},
			{
				"id": "rare",
				"name": "Редкая",
				"dropChance": 15,
				"cooldown": 3
			},
			{
				"id": "epic",
				"name": "Эпическая",
				"dropChance": 8,
				"cooldown": 3
			},
			{
				"id": "legendary",
				"name": "Легендарная",
				"dropChance": 2,
				"cooldown": 4
			}
		],
		characters: [
			{
				"id": "sergey_feoktistov",
				"name": "Сергей Феоктистов"
			},
			{
				"id": "nikita_yudaev",
				"name": "Никита Юдаев"
			},
			{
				"id": "gleb_kozlenko",
				"name": "Глеб Козленко"
			},
			{
				"id": "danila_polushin",
				"name": "Данила Полушин"
			},
			{
				"id": "pavel_ilyin",
				"name": "Павел Ильин"
			},
			{
				"id": "anatoly_losev",
				"name": "Анатолий Лосев"
			},
			{
				"id": "anton_mosalev",
				"name": "Антон Мосалев"
			},
			{
				"id": "timur_golubenkov",
				"name": "Тимур Голубёнков"
			},
			{
				"id": "nikita_bogadov",
				"name": "Никита Богадов (Бага)"
			},
			{
				"id": "sergey_ilyukhin",
				"name": "Сергей Ильюхин"
			},
			{
				"id": "anatoly_bragin",
				"name": "Анатолий Брагин"
			},
			{
				"id": "maxim_sapozhnikov",
				"name": "Максим Сапожников"
			},
			{
				"id": "mikhail_sokolov",
				"name": "Михаил Соколов"
			},
			{
				"id": "vanya_dyba",
				"name": "Ваня Дыба"
			},
			{
				"id": "arseniy_lityazhinsky",
				"name": "Арсений Литяжинский"
			},
			{
				"id": "vitaly_yudkin",
				"name": "Виталий Юдкин (Депутат)"
			}
		],
		cards: [
			{
				"id": "C001",
				"characterId": "sergey_feoktistov",
				"characterName": "Сергей Феоктистов",
				"name": "А я тебе говорю!",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 защиты на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C002",
				"characterId": "sergey_feoktistov",
				"characterName": "Сергей Феоктистов",
				"name": "Мем вне контекста",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 атаки на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C003",
				"characterId": "sergey_feoktistov",
				"characterName": "Сергей Феоктистов",
				"name": "Нейросеть, сделай красиво",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 скорости и +1 атаки на 2 раунда.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C004",
				"characterId": "sergey_feoktistov",
				"characterName": "Сергей Феоктистов",
				"name": "Я это уже видел",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+3 защиты на 2 раунда.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C005",
				"characterId": "sergey_feoktistov",
				"characterName": "Сергей Феоктистов",
				"name": "Работа на два фронта",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Две последовательные обычные атаки; каждая отдельно проверяет уклонение и крит. Если первая атака уничтожает цель, вторая отменяется.",
					"cooldown": 4,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C006",
				"characterId": "nikita_yudaev",
				"characterName": "Никита Юдаев",
				"name": "Стафло под рукой",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 защиты на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C007",
				"characterId": "nikita_yudaev",
				"characterName": "Никита Юдаев",
				"name": "Видеокружок Будённого",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 скорости на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C008",
				"characterId": "nikita_yudaev",
				"characterName": "Никита Юдаев",
				"name": "Организаторский талант",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 атаки и +2 защиты на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C009",
				"characterId": "nikita_yudaev",
				"characterName": "Никита Юдаев",
				"name": "Пыльца",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Все 3 союзника получают +2 защиты на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C010",
				"characterId": "nikita_yudaev",
				"characterName": "Никита Юдаев",
				"name": "Ящики остаются у меня",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+3 защиты на 2 раунда; лечение 4 HP.",
					"cooldown": 4,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C011",
				"characterId": "gleb_kozlenko",
				"characterName": "Глеб Козленко",
				"name": "Нашёл дешевле",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 атаки на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C012",
				"characterId": "gleb_kozlenko",
				"characterName": "Глеб Козленко",
				"name": "Рынок просел",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 защиты на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C013",
				"characterId": "gleb_kozlenko",
				"characterName": "Глеб Козленко",
				"name": "Холодный расчёт",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 атаки и +1 скорости на 2 раунда.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C014",
				"characterId": "gleb_kozlenko",
				"characterName": "Глеб Козленко",
				"name": "Арбитраж",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "5 прямого урона и лечение 3 HP.",
					"cooldown": 3,
					"resolutionNote": "Прямой урон игнорирует защиту. Фиксированный урон уменьшается на текущую защиту цели, минимум до 1."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C015",
				"characterId": "gleb_kozlenko",
				"characterName": "Глеб Козленко",
				"name": "Сделка века",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+3 атаки на 2 раунда; атаки игнорируют 2 защиты противника.",
					"cooldown": 4,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C016",
				"characterId": "danila_polushin",
				"characterName": "Данила Полушин",
				"name": "Крепкий орешек",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 защиты на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C017",
				"characterId": "danila_polushin",
				"characterName": "Данила Полушин",
				"name": "Регбийный таран",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "4 фиксированного урона (уменьшается на защиту цели).",
					"cooldown": 2,
					"resolutionNote": "Фиксированный урон: итог = max(1, 4 − текущая защита цели). Не игнорирует защиту."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C018",
				"characterId": "danila_polushin",
				"characterName": "Данила Полушин",
				"name": "Сломать ключ",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "5 прямого урона.",
					"cooldown": 3,
					"resolutionNote": "Прямой урон игнорирует защиту. Фиксированный урон уменьшается на текущую защиту цели, минимум до 1."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C019",
				"characterId": "danila_polushin",
				"characterName": "Данила Полушин",
				"name": "Стена из мышц",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+3 защиты на 2 раунда; первый входящий удар каждого раунда дополнительно снижается на 1.",
					"cooldown": 3,
					"resolutionNote": "+3 защиты на 2 раунда. Дополнительное снижение на 1 применяется к первому отдельному попаданию, полученному Данилой в каждом раунде, после расчёта обычного урона. Срабатывает и на прямой урон. Для многоударной атаки — только на первое попадание."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C020",
				"characterId": "danila_polushin",
				"characterName": "Данила Полушин",
				"name": "Добрый гигант",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Лечение 5 HP и +3 защиты на 2 раунда.",
					"cooldown": 4,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C021",
				"characterId": "pavel_ilyin",
				"characterName": "Павел Ильин",
				"name": "Пункт выдачи",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 защиты на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C022",
				"characterId": "pavel_ilyin",
				"characterName": "Павел Ильин",
				"name": "Всё на красное",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Случайно: +2 атаки ИЛИ +2 защиты на 2 раунда.",
					"cooldown": 2,
					"resolutionNote": "Случайный выбор 50/50: +2 атаки ИЛИ +2 защиты на 2 раунда."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C023",
				"characterId": "pavel_ilyin",
				"characterName": "Павел Ильин",
				"name": "Неожиданная посылка",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Лечение 4 HP и +1 атака на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C024",
				"characterId": "pavel_ilyin",
				"characterName": "Павел Ильин",
				"name": "Двойная ставка",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Случайно: 6 прямого урона ИЛИ лечение 6 HP.",
					"cooldown": 3,
					"resolutionNote": "Случайный выбор 50/50: 6 прямого урона противнику ИЛИ лечение Павла на 6 HP."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C025",
				"characterId": "pavel_ilyin",
				"characterName": "Павел Ильин",
				"name": "Казино всегда выигрывает",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "3 независимых результата: каждый — 3 прямого урона ИЛИ лечение 3 HP.",
					"cooldown": 4,
					"resolutionNote": "Три независимых броска 50/50. Каждый результат: 3 прямого урона противнику ИЛИ лечение Павла на 3 HP. Если противник погибает, оставшиеся броски отменяются."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C026",
				"characterId": "anatoly_losev",
				"characterName": "Анатолий Лосев",
				"name": "На биту",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 атаки на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C027",
				"characterId": "anatoly_losev",
				"characterName": "Анатолий Лосев",
				"name": "Контроль карты",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 скорости на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C028",
				"characterId": "anatoly_losev",
				"characterName": "Анатолий Лосев",
				"name": "Плотный флоу",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "2 удара по 4 фиксированного урона (уменьшается на защиту цели); каждый отдельно проверяет уклонение и крит.",
					"cooldown": 3,
					"resolutionNote": "Два отдельных попадания по 4 фиксированного урона. Каждый удар: max(1, 4 − текущая защита цели); отдельно проверяются уклонение и крит. Если цель погибла, второй удар отменяется."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C029",
				"characterId": "anatoly_losev",
				"characterName": "Анатолий Лосев",
				"name": "Зелёная зона",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+3 защиты на 2 раунда и лечение 3 HP.",
					"cooldown": 3,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C030",
				"characterId": "anatoly_losev",
				"characterName": "Анатолий Лосев",
				"name": "LOSEV: Финальный раунд",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "6 прямого урона и +2 защиты на 1 раунд.",
					"cooldown": 4,
					"resolutionNote": "Прямой урон игнорирует защиту. Фиксированный урон уменьшается на текущую защиту цели, минимум до 1."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C031",
				"characterId": "anton_mosalev",
				"characterName": "Антон Мосалев",
				"name": "Подколол",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 атаки на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C032",
				"characterId": "anton_mosalev",
				"characterName": "Антон Мосалев",
				"name": "Панчи прилетели",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "4 прямого урона.",
					"cooldown": 2,
					"resolutionNote": "Прямой урон игнорирует защиту. Фиксированный урон уменьшается на текущую защиту цели, минимум до 1."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C033",
				"characterId": "anton_mosalev",
				"characterName": "Антон Мосалев",
				"name": "Раунд за мной",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 атаки и −1 скорость на 2 раунда.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C034",
				"characterId": "anton_mosalev",
				"characterName": "Антон Мосалев",
				"name": "Четвероногий менеджер",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Пёс наносит 5 прямого урона; противник −2 скорости на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Прямой урон игнорирует защиту. Фиксированный урон уменьшается на текущую защиту цели, минимум до 1."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C035",
				"characterId": "anton_mosalev",
				"characterName": "Антон Мосалев",
				"name": "Антон Ami: Без цензуры",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "3 удара по 3 фиксированного урона (уменьшается на защиту цели); каждый отдельно проверяет уклонение и крит; остановка при смерти цели.",
					"cooldown": 4,
					"resolutionNote": "Три отдельных попадания по 3 фиксированного урона. Каждый удар: max(1, 3 − текущая защита цели); отдельно проверяются уклонение и крит. Серия прекращается при смерти цели."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C036",
				"characterId": "timur_golubenkov",
				"characterName": "Тимур Голубёнков",
				"name": "Разогрев перед каткой",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 скорости на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C037",
				"characterId": "timur_golubenkov",
				"characterName": "Тимур Голубёнков",
				"name": "Старые рефлексы",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 атаки на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C038",
				"characterId": "timur_golubenkov",
				"characterName": "Тимур Голубёнков",
				"name": "Помню эту карту",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 атаки и +2 защиты на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C039",
				"characterId": "timur_golubenkov",
				"characterName": "Тимур Голубёнков",
				"name": "Когда-то я был хорош",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "2 удара по 4 фиксированного урона (уменьшается на защиту цели); каждый отдельно проверяет уклонение и крит.",
					"cooldown": 3,
					"resolutionNote": "Два отдельных попадания по 4 фиксированного урона. Каждый удар: max(1, 4 − текущая защита цели); отдельно проверяются уклонение и крит. Если цель погибла, второй удар отменяется."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C040",
				"characterId": "timur_golubenkov",
				"characterName": "Тимур Голубёнков",
				"name": "Раз в году, но метко",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "6 прямого урона; нельзя уклониться, крит невозможен.",
					"cooldown": 4,
					"resolutionNote": "Прямой урон игнорирует защиту. Фиксированный урон уменьшается на текущую защиту цели, минимум до 1."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C041",
				"characterId": "nikita_bogadov",
				"characterName": "Никита Богадов (Бага)",
				"name": "Повторить заказ",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Лечение 3 HP.",
					"cooldown": 2,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C042",
				"characterId": "nikita_bogadov",
				"characterName": "Никита Богадов (Бага)",
				"name": "Бармен на смене",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 защиты и +1 атака на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C043",
				"characterId": "nikita_bogadov",
				"characterName": "Никита Богадов (Бага)",
				"name": "You'll Never Walk Alone",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Все 3 союзника получают +2 атаки на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C044",
				"characterId": "nikita_bogadov",
				"characterName": "Никита Богадов (Бага)",
				"name": "Красно-белый характер",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "5 фиксированного урона (уменьшается на защиту цели) и +2 защиты на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "5 фиксированного урона: max(1, 5 − текущая защита цели); дополнительно +2 защиты Баге на 1 раунд."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C045",
				"characterId": "nikita_bogadov",
				"characterName": "Никита Богадов (Бага)",
				"name": "Последний раунд в баре",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "5 фиксированного урона (уменьшается на защиту цели), лечение 4 HP и +2 атаки на 1 раунд.",
					"cooldown": 4,
					"resolutionNote": "5 фиксированного урона: max(1, 5 − текущая защита цели); затем лечение Баги на 4 HP и +2 атаки на 1 раунд."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C046",
				"characterId": "sergey_ilyukhin",
				"characterName": "Сергей Ильюхин",
				"name": "А водички принесите",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Лечение 3 HP.",
					"cooldown": 2,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C047",
				"characterId": "sergey_ilyukhin",
				"characterName": "Сергей Ильюхин",
				"name": "Глоток свежести",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 защиты на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C048",
				"characterId": "sergey_ilyukhin",
				"characterName": "Сергей Ильюхин",
				"name": "Бегуны Кайфологи",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 скорости на 2 раунда.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C049",
				"characterId": "sergey_ilyukhin",
				"characterName": "Сергей Ильюхин",
				"name": "Я не понял мем",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 атаки и −1 скорость на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C050",
				"characterId": "sergey_ilyukhin",
				"characterName": "Сергей Ильюхин",
				"name": "Водный марафон",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Лечение 5 HP; +2 защиты и +1 скорость на 2 раунда.",
					"cooldown": 4,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C051",
				"characterId": "anatoly_bragin",
				"characterName": "Анатолий Брагин",
				"name": "Ну что, по одной?",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 атаки на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C052",
				"characterId": "anatoly_bragin",
				"characterName": "Анатолий Брагин",
				"name": "Душа компании",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+3 защиты на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C053",
				"characterId": "anatoly_bragin",
				"characterName": "Анатолий Брагин",
				"name": "На посошок",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Лечение 4 HP и +1 атака на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C054",
				"characterId": "anatoly_bragin",
				"characterName": "Анатолий Брагин",
				"name": "Последний на танцполе",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 защиты на 2 раунда; лечение 1 HP в конце своего хода в течение 2 ходов.",
					"cooldown": 3,
					"resolutionNote": "+2 защиты на 2 раунда. Дополнительно лечение 1 HP в конце хода Анатолия, применившего способность, и в конце его следующего собственного хода (два срабатывания). Не лечит погибшего бойца и не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C055",
				"characterId": "anatoly_bragin",
				"characterName": "Анатолий Брагин",
				"name": "Самарский размах",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Лечение 5 HP; +2 атаки и +2 защиты на 1 раунд.",
					"cooldown": 4,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C056",
				"characterId": "maxim_sapozhnikov",
				"characterName": "Максим Сапожников",
				"name": "Командир сказал",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 защиты на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C057",
				"characterId": "maxim_sapozhnikov",
				"characterName": "Максим Сапожников",
				"name": "Переговоры окончены",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 атаки на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C058",
				"characterId": "maxim_sapozhnikov",
				"characterName": "Максим Сапожников",
				"name": "Собрать отряд",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Все 3 союзника получают +2 защиты на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C059",
				"characterId": "maxim_sapozhnikov",
				"characterName": "Максим Сапожников",
				"name": "Исторический манёвр",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "5 прямого урона и +2 защиты на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Прямой урон игнорирует защиту. Фиксированный урон уменьшается на текущую защиту цели, минимум до 1."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C060",
				"characterId": "maxim_sapozhnikov",
				"characterName": "Максим Сапожников",
				"name": "Приказ командира",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Все 3 союзника +2 атаки и +2 защиты на 1 раунд; Максим лечится на 3 HP.",
					"cooldown": 4,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C061",
				"characterId": "mikhail_sokolov",
				"characterName": "Михаил Соколов",
				"name": "Перезагрузочка",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Лечение 3 HP.",
					"cooldown": 2,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C062",
				"characterId": "mikhail_sokolov",
				"characterName": "Михаил Соколов",
				"name": "Системное обновление",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 защиты и +1 скорость на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C063",
				"characterId": "mikhail_sokolov",
				"characterName": "Михаил Соколов",
				"name": "Администратор системы",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Себе +2 защиты; противнику −2 атаки на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C064",
				"characterId": "mikhail_sokolov",
				"characterName": "Михаил Соколов",
				"name": "Московская прописка",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+3 защиты на 2 раунда и лечение 3 HP.",
					"cooldown": 3,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C065",
				"characterId": "mikhail_sokolov",
				"characterName": "Михаил Соколов",
				"name": "Ипотека одобрена",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Себе +3 защиты, противнику −2 атаки на 2 раунда; лечение 4 HP.",
					"cooldown": 4,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C066",
				"characterId": "vanya_dyba",
				"characterName": "Ваня Дыба",
				"name": "Первый выход на сцену",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 скорости на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C067",
				"characterId": "vanya_dyba",
				"characterName": "Ваня Дыба",
				"name": "Шутка зашла",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 атаки на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C068",
				"characterId": "vanya_dyba",
				"characterName": "Ваня Дыба",
				"name": "Тектоник возвращается",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 скорости и +1 атака на 2 раунда.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C069",
				"characterId": "vanya_dyba",
				"characterName": "Ваня Дыба",
				"name": "Импровизация",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Случайно: 6 прямого урона ИЛИ лечение 5 HP ИЛИ +2 атаки и +2 защиты на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Случайный выбор с равными шансами 1/3: 6 прямого урона противнику ИЛИ лечение Вани на 5 HP ИЛИ +2 атаки и +2 защиты Ване на 1 раунд."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C070",
				"characterId": "vanya_dyba",
				"characterName": "Ваня Дыба",
				"name": "Дыба шоу",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "5 фиксированного урона (уменьшается на защиту цели), лечение 4 HP и +2 скорости на 1 раунд.",
					"cooldown": 4,
					"resolutionNote": "5 фиксированного урона: max(1, 5 − текущая защита цели); затем лечение Вани на 4 HP и +2 скорости на 1 раунд."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C071",
				"characterId": "arseniy_lityazhinsky",
				"characterName": "Арсений Литяжинский",
				"name": "А давайте я вам расскажу",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 атаки на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C072",
				"characterId": "arseniy_lityazhinsky",
				"characterName": "Арсений Литяжинский",
				"name": "Коммерческое предложение",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 атаки и +1 защита на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C073",
				"characterId": "arseniy_lityazhinsky",
				"characterName": "Арсений Литяжинский",
				"name": "Согласовано с руководством",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "5 прямого урона и лечение 3 HP.",
					"cooldown": 3,
					"resolutionNote": "Прямой урон игнорирует защиту. Фиксированный урон уменьшается на текущую защиту цели, минимум до 1."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C074",
				"characterId": "arseniy_lityazhinsky",
				"characterName": "Арсений Литяжинский",
				"name": "На кууухниии!",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Все 3 союзника получают +2 атаки на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C075",
				"characterId": "arseniy_lityazhinsky",
				"characterName": "Арсений Литяжинский",
				"name": "План продаж перевыполнен",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "6 прямого урона, лечение 4 HP и +2 атаки на 1 раунд.",
					"cooldown": 4,
					"resolutionNote": "Прямой урон игнорирует защиту. Фиксированный урон уменьшается на текущую защиту цели, минимум до 1."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C076",
				"characterId": "vitaly_yudkin",
				"characterName": "Виталий Юдкин (Депутат)",
				"name": "Прошу слова",
				"rarity": "common",
				"rarityName": "Обычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 атаки на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C077",
				"characterId": "vitaly_yudkin",
				"characterName": "Виталий Юдкин (Депутат)",
				"name": "Заседание объявляется открытым",
				"rarity": "uncommon",
				"rarityName": "Необычная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "+2 защиты и +1 скорость на 1 раунд.",
					"cooldown": 2,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C078",
				"characterId": "vitaly_yudkin",
				"characterName": "Виталий Юдкин (Депутат)",
				"name": "Поправка принята",
				"rarity": "rare",
				"rarityName": "Редкая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 атаки, себе +2 атаки на 1 раунд.",
					"cooldown": 3,
					"resolutionNote": "Эффект применяется к указанному персонажу/цели; длительность и ограничения — по общим правилам боя."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C079",
				"characterId": "vitaly_yudkin",
				"characterName": "Виталий Юдкин (Депутат)",
				"name": "Внеплановое заседание",
				"rarity": "epic",
				"rarityName": "Эпическая",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "6 прямого урона.",
					"cooldown": 3,
					"resolutionNote": "Прямой урон игнорирует защиту. Фиксированный урон уменьшается на текущую защиту цели, минимум до 1."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			},
			{
				"id": "C080",
				"characterId": "vitaly_yudkin",
				"characterName": "Виталий Юдкин (Депутат)",
				"name": "Постановление обязательно к исполнению",
				"rarity": "legendary",
				"rarityName": "Легендарная",
				"stats": {
					"hp": 24,
					"attack": 7,
					"defense": 4,
					"speed": 6
				},
				"ability": {
					"text": "Противник −2 атаки и −1 скорость; себе +3 защиты и лечение 4 HP; эффекты характеристик на 1 раунд.",
					"cooldown": 4,
					"resolutionNote": "Лечение получает сам персонаж карточки, если в тексте явно не указана другая цель. Максимум HP — 24; погибшего бойца не воскрешает."
				},
				"quote": null,
				"dataStatus": "approved",
				"visualStatus": "tracked_separately"
			}
		],
		rulesNotes: [
			"Все 80 игровых карточек утверждены; визуальный статус учитывается отдельно.",
			"Базовые характеристики: 24 HP / 7 атака / 4 защита / 6 скорость.",
			"Перезарядка: обычная 2, необычная 2, редкая 3, эпическая 3, легендарная 4 раунда.",
			"Фиксированный урон = max(1, указанное значение − текущая защита цели); прямой урон игнорирует защиту.",
			"Многоударные способности отдельно проверяют уклонение и крит на каждом попадании; после смерти цели серия прекращается.",
			"Комбинированная способность: сначала урон, затем лечение и усиления применяющего бойца/союзников; эффекты на погибшую цель не применяются; лечение не воскрешает.",
			"C022 и C024: случайные исходы 50/50; C025: три независимых броска 50/50; C069: три исхода с шансом 1/3.",
			"C019: дополнительное снижение 1 урона применяется к первому отдельному попаданию в каждом раунде после обычного расчёта, включая прямой урон.",
			"C054: постепенное лечение срабатывает в конце хода применения и в конце следующего собственного хода.",
			"Все случайные результаты определяются сервером."
		]
	};
	// tools/battle-sim-v2/config.ts
	/**
	* Экспериментальная боевая система «ЧленПипенск» v2 (идея — SWGoH).
	*
	* Файл содержит только данные и правила: характеристики 16 персонажей, базовые
	* атаки, 80 способностей карт, роли и константы. Движок — в engine.ts.
	* Рабочее приложение, каталог, API и старый симулятор не используются и не меняются.
	*/
	/** Перезарядка способности зависит от редкости карты (в собственных ходах карты). */
	var RARITY_COOLDOWN$1 = {
		common: 2,
		uncommon: 2,
		rare: 3,
		epic: 3,
		legendary: 4
	};
	var hit$1 = (mult, opts = {}) => {
		var _opts$hits, _opts$target, _opts$direct;
		return {
			t: "damage",
			mult,
			hits: (_opts$hits = opts.hits) !== null && _opts$hits !== void 0 ? _opts$hits : 1,
			target: (_opts$target = opts.target) !== null && _opts$target !== void 0 ? _opts$target : "enemy",
			direct: (_opts$direct = opts.direct) !== null && _opts$direct !== void 0 ? _opts$direct : false
		};
	};
	var heal$1 = (pct, target = "lowestAlly") => ({
		t: "heal",
		pct,
		target
	});
	var buff$1 = (effect, turns, target = "self") => ({
		t: "effect",
		effect,
		turns,
		target
	});
	var tmUp = (pct, target = "self") => ({
		t: "tm",
		pct,
		target
	});
	var strip = (kind = "buff", target = "enemy") => ({
		t: "dispel",
		kind,
		target
	});
	var roll = (...options) => ({
		t: "chance",
		options
	});
	var basic = (name, mult, ...extra) => ({
		basicName: name,
		basicSteps: [hit$1(mult), ...extra]
	});
	var CHARACTERS$1 = [
		{
			id: "sergey_feoktistov",
			name: "Сергей Феоктистов",
			role: "support",
			hp: 1048,
			attack: 138,
			defense: 65,
			speed: 121,
			...basic("Реплика в чат", 1)
		},
		{
			id: "nikita_yudaev",
			name: "Никита Юдаев",
			role: "support",
			hp: 1043,
			attack: 138,
			defense: 65,
			speed: 119,
			...basic("Стафло под рукой", .95, tmUp(5, "lowestAlly"))
		},
		{
			id: "gleb_kozlenko",
			name: "Глеб Козленко",
			role: "attacker",
			hp: 1001,
			attack: 141,
			defense: 55,
			speed: 124,
			...basic("Нашёл дешевле", 1.1)
		},
		{
			id: "danila_polushin",
			name: "Данила Полушин",
			role: "tank",
			hp: 1238,
			attack: 127,
			defense: 90,
			speed: 116,
			...basic("Таран", 1.05)
		},
		{
			id: "pavel_ilyin",
			name: "Павел Ильин",
			role: "support",
			hp: 1043,
			attack: 133,
			defense: 60,
			speed: 120,
			...basic("Ставка", 1)
		},
		{
			id: "anatoly_losev",
			name: "Анатолий Лосев",
			role: "attacker",
			hp: 1030,
			attack: 137,
			defense: 55,
			speed: 125,
			...basic("Бита", 1.1)
		},
		{
			id: "anton_mosalev",
			name: "Антон Мосалев",
			role: "attacker",
			hp: 989,
			attack: 145,
			defense: 50,
			speed: 125,
			...basic("Панч", 1, buff$1("dot", 1, "enemy"))
		},
		{
			id: "timur_golubenkov",
			name: "Тимур Голубёнков",
			role: "attacker",
			hp: 977,
			attack: 149,
			defense: 50,
			speed: 127,
			...basic("Рефлекс", 1.05)
		},
		{
			id: "nikita_bogadov",
			name: "Никита Богадов (Бага)",
			role: "support",
			hp: 1072,
			attack: 129,
			defense: 70,
			speed: 118,
			...basic("Напиток", .95, heal$1(.05, "self"))
		},
		{
			id: "sergey_ilyukhin",
			name: "Сергей Ильюхин",
			role: "support",
			hp: 1061,
			attack: 133,
			defense: 65,
			speed: 122,
			...basic("Водички", .95, tmUp(5, "self"))
		},
		{
			id: "anatoly_bragin",
			name: "Анатолий Брагин",
			role: "tank",
			hp: 1233,
			attack: 125,
			defense: 80,
			speed: 118,
			...basic("По одной", 1)
		},
		{
			id: "maxim_sapozhnikov",
			name: "Максим Сапожников",
			role: "support",
			hp: 1072,
			attack: 133,
			defense: 70,
			speed: 119,
			...basic("Приказ", .95, tmUp(5, "lowestAlly"))
		},
		{
			id: "mikhail_sokolov",
			name: "Михаил Соколов",
			role: "tank",
			hp: 1227,
			attack: 128,
			defense: 85,
			speed: 117,
			...basic("Патч", 1, buff$1("defenseUp", 1, "self"))
		},
		{
			id: "vanya_dyba",
			name: "Ваня Дыба",
			role: "attacker",
			hp: 1001,
			attack: 137,
			defense: 55,
			speed: 125,
			...basic("Импров", 1.05)
		},
		{
			id: "arseniy_lityazhinsky",
			name: "Арсений Литяжинский",
			role: "attacker",
			hp: 1019,
			attack: 133,
			defense: 55,
			speed: 123,
			...basic("Питч", 1.05)
		},
		{
			id: "vitaly_yudkin",
			name: "Виталий Юдкин (Депутат)",
			role: "tank",
			hp: 1215,
			attack: 128,
			defense: 85,
			speed: 119,
			...basic("Слово", 1, tmUp(5, "self"))
		}
	];
	var ABILITY_SPECS = {
		C001: {
			steps: [hit$1(1.1), buff$1("defenseUp", 2, "self")],
			text: "Удар 110% атаки; себе +50% защиты на 2 хода."
		},
		C002: {
			steps: [hit$1(1.2), buff$1("attackDown", 2, "enemy")],
			text: "Удар 120% атаки; цели −25% атаки на 2 хода."
		},
		C003: {
			steps: [
				hit$1(1.05),
				buff$1("speedUp", 2, "bestAlly"),
				buff$1("attackUp", 2, "bestAlly")
			],
			text: "Удар 105% атаки; союзнику +25% скорости и +35% атаки на 2 хода."
		},
		C004: {
			steps: [
				hit$1(.9),
				buff$1("defenseUp", 2, "allAllies"),
				heal$1(.1, "lowestAlly")
			],
			text: "Всем союзникам +50% защиты на 2 хода и 10% HP самому раненому."
		},
		C005: {
			steps: [hit$1(.9, { hits: 2 }), buff$1("attackDown", 2, "enemy")],
			text: "Два удара по 90% атаки; цели −25% атаки на 2 хода."
		},
		C006: {
			steps: [hit$1(1.1), buff$1("defenseUp", 2, "self")],
			text: "Удар 110% атаки; себе +50% защиты на 2 хода."
		},
		C007: {
			steps: [hit$1(1.2), buff$1("speedDown", 2, "enemy")],
			text: "Удар 120% атаки; цели −20% скорости на 2 хода."
		},
		C008: {
			steps: [
				hit$1(1.15),
				buff$1("attackUp", 2, "bestAlly"),
				buff$1("defenseUp", 2, "bestAlly")
			],
			text: "Удар 115% атаки; союзнику +35% атаки и +50% защиты на 2 хода."
		},
		C009: {
			steps: [
				buff$1("defenseUp", 2, "allAllies"),
				heal$1(.1, "lowestAlly"),
				hit$1(.9)
			],
			text: "Всем союзникам +50% защиты на 2 хода, 10% HP союзнику и удар 90% атаки."
		},
		C010: {
			steps: [
				hit$1(1.2),
				heal$1(.15, "lowestAlly"),
				buff$1("defenseUp", 2, "allAllies")
			],
			text: "Удар 120% атаки, 15% HP союзнику и +50% защиты всем союзникам на 2 хода."
		},
		C011: {
			steps: [hit$1(1.1), buff$1("attackUp", 2, "self")],
			text: "Удар 110% атаки; себе +35% атаки на 2 хода."
		},
		C012: {
			steps: [hit$1(1.3), buff$1("defenseDown", 2, "enemy")],
			text: "Удар 130% атаки; цели −30% защиты на 2 хода."
		},
		C013: {
			steps: [
				hit$1(1.15),
				buff$1("attackUp", 2, "bestAlly"),
				buff$1("speedUp", 2, "bestAlly")
			],
			text: "Удар 115% атаки; союзнику +35% атаки и +25% скорости на 2 хода."
		},
		C014: {
			steps: [hit$1(1.5, { direct: true }), heal$1(.1, "self")],
			text: "Прямой урон 150% атаки; себе 10% HP."
		},
		C015: {
			steps: [
				hit$1(1.4),
				buff$1("attackUp", 3, "self"),
				buff$1("defenseDown", 3, "enemy")
			],
			text: "Удар 140% атаки; себе +35% атаки, цели −30% защиты на 3 хода."
		},
		C016: {
			steps: [hit$1(1.15), buff$1("defenseUp", 2, "self")],
			text: "Удар 115% атаки; себе +50% защиты на 2 хода."
		},
		C017: {
			steps: [hit$1(1.4)],
			text: "Удар 140% атаки, уменьшается защитой цели."
		},
		C018: {
			steps: [hit$1(1.5, { direct: true })],
			text: "Прямой урон 150% атаки."
		},
		C019: {
			steps: [
				hit$1(1),
				buff$1("taunt", 1, "self"),
				buff$1("retribution", 1, "self"),
				buff$1("defenseUp", 2, "self")
			],
			text: "Удар 100% атаки; провокация и ответный удар на 1 ход, +50% защиты на 2 хода."
		},
		C020: {
			steps: [
				hit$1(1.2),
				heal$1(.2, "lowestAlly"),
				buff$1("defenseUp", 2, "self")
			],
			text: "Удар 120% атаки, 20% HP союзнику и +50% защиты себе на 2 хода."
		},
		C021: {
			steps: [hit$1(1.1), buff$1("defenseUp", 2, "self")],
			text: "Удар 110% атаки; себе +50% защиты на 2 хода."
		},
		C022: {
			steps: [hit$1(1), roll([buff$1("attackUp", 2, "self")], [buff$1("defenseUp", 2, "self")])],
			text: "Удар 100% атаки; 50/50: себе +35% атаки или +50% защиты на 2 хода."
		},
		C023: {
			steps: [hit$1(1.1), heal$1(.2, "lowestAlly")],
			text: "Удар 110% атаки и 18% HP самому раненому союзнику."
		},
		C024: {
			steps: [roll([hit$1(1.5, { direct: true })], [heal$1(.25, "lowestAlly"), buff$1("defenseUp", 2, "self")])],
			text: "50/50: прямой урон 150% атаки или 25% HP союзнику и +50% защиты себе."
		},
		C025: {
			steps: [
				roll([hit$1(.7, { direct: true })], [heal$1(.07, "lowestAlly")]),
				roll([hit$1(.7, { direct: true })], [heal$1(.07, "lowestAlly")]),
				roll([hit$1(.7, { direct: true })], [heal$1(.07, "lowestAlly")])
			],
			text: "Три независимых 50/50: 70% прямого урона или лечение 7% HP."
		},
		C026: {
			steps: [hit$1(1.15), buff$1("attackUp", 2, "self")],
			text: "Удар 115% атаки; себе +35% атаки на 2 хода."
		},
		C027: {
			steps: [hit$1(1.2), buff$1("speedDown", 2, "enemy")],
			text: "Удар 120% атаки; цели −20% скорости на 2 хода."
		},
		C028: {
			steps: [hit$1(.85, { hits: 2 })],
			text: "Два удара по 85% атаки с отдельными критами."
		},
		C029: {
			steps: [
				hit$1(1.3),
				buff$1("defenseUp", 2, "self"),
				heal$1(.12, "self")
			],
			text: "Удар 130% атаки, 12% HP и +50% защиты себе на 2 хода."
		},
		C030: {
			steps: [hit$1(1.5, { direct: true }), buff$1("defenseUp", 2, "self")],
			text: "Прямой урон 150% атаки и +50% защиты себе на 2 хода."
		},
		C031: {
			steps: [hit$1(1.15), buff$1("attackDown", 2, "enemy")],
			text: "Удар 115% атаки; цели −25% атаки на 2 хода."
		},
		C032: {
			steps: [hit$1(1.4, { direct: true })],
			text: "Прямой урон 140% атаки."
		},
		C033: {
			steps: [
				hit$1(1.3),
				buff$1("attackDown", 2, "enemy"),
				buff$1("speedDown", 2, "enemy")
			],
			text: "Удар 130% атаки; цели −25% атаки и −20% скорости на 2 хода."
		},
		C034: {
			steps: [
				hit$1(1.3, { direct: true }),
				buff$1("speedDown", 2, "enemy"),
				buff$1("healBlock", 2, "enemy")
			],
			text: "Прямой урон 130% атаки; цели −20% скорости и блок лечения на 2 хода."
		},
		C035: {
			steps: [hit$1(.65, { hits: 3 }), buff$1("dot", 2, "enemy")],
			text: "Три удара по 65% атаки; цели кровотечение на 2 хода."
		},
		C036: {
			steps: [hit$1(1.1), buff$1("speedUp", 2, "self")],
			text: "Удар 110% атаки; себе +25% скорости на 2 хода."
		},
		C037: {
			steps: [hit$1(1.15), buff$1("attackUp", 2, "self")],
			text: "Удар 115% атаки; себе +35% атаки на 2 хода."
		},
		C038: {
			steps: [
				hit$1(1.3),
				buff$1("attackUp", 2, "self"),
				buff$1("defenseUp", 2, "self")
			],
			text: "Удар 130% атаки; себе +35% атаки и +50% защиты на 2 хода."
		},
		C039: {
			steps: [hit$1(.9, { hits: 2 })],
			text: "Два удара по 90% атаки."
		},
		C040: {
			steps: [hit$1(1.6, { direct: true })],
			text: "Прямой урон 160% атаки; крит невозможен."
		},
		C041: {
			steps: [heal$1(.2, "lowestAlly"), hit$1(1)],
			text: "Лечение 15% HP союзнику и удар 100% атаки."
		},
		C042: {
			steps: [
				hit$1(1.1),
				buff$1("defenseUp", 2, "bestAlly"),
				buff$1("attackUp", 2, "bestAlly")
			],
			text: "Удар 110% атаки; союзнику +50% защиты и +35% атаки на 2 хода."
		},
		C043: {
			steps: [
				buff$1("attackUp", 2, "allAllies"),
				heal$1(.1, "lowestAlly"),
				hit$1(.9)
			],
			text: "Всем союзникам +35% атаки на 2 хода, 10% HP союзнику и удар 90% атаки."
		},
		C044: {
			steps: [hit$1(1.3), buff$1("defenseUp", 2, "self")],
			text: "Удар 130% атаки; себе +50% защиты на 2 хода."
		},
		C045: {
			steps: [
				hit$1(1.2),
				heal$1(.15, "lowestAlly"),
				buff$1("attackUp", 2, "allAllies")
			],
			text: "Удар 120% атаки, 12% HP союзнику и +35% атаки всем союзникам на 2 хода."
		},
		C046: {
			steps: [heal$1(.2, "lowestAlly"), hit$1(1)],
			text: "Лечение 15% HP союзнику и удар 100% атаки."
		},
		C047: {
			steps: [hit$1(1.1), buff$1("defenseUp", 2, "self")],
			text: "Удар 110% атаки; себе +50% защиты на 2 хода."
		},
		C048: {
			steps: [hit$1(1.1), buff$1("speedUp", 3, "bestAlly")],
			text: "Удар 110% атаки; союзнику +25% скорости на 3 хода."
		},
		C049: {
			steps: [
				hit$1(1.2),
				buff$1("attackDown", 2, "enemy"),
				buff$1("abilityBlock", 2, "enemy")
			],
			text: "Удар 120% атаки; цели −25% атаки и блок способностей на 2 хода."
		},
		C050: {
			steps: [
				heal$1(.22, "lowestAlly"),
				buff$1("defenseUp", 2, "allAllies"),
				buff$1("speedUp", 2, "self"),
				hit$1(.9)
			],
			text: "Лечение 20% HP, +50% защиты всем союзникам, +25% скорости себе и удар 90% атаки."
		},
		C051: {
			steps: [hit$1(1.15), buff$1("attackUp", 2, "self")],
			text: "Удар 115% атаки; себе +35% атаки на 2 хода."
		},
		C052: {
			steps: [
				hit$1(1),
				buff$1("taunt", 1, "self"),
				buff$1("retribution", 1, "self"),
				buff$1("defenseUp", 2, "self")
			],
			text: "Удар 100% атаки; провокация и ответный удар на 1 ход, +50% защиты на 2 хода."
		},
		C053: {
			steps: [
				hit$1(1.2),
				heal$1(.15, "self"),
				buff$1("attackUp", 2, "self")
			],
			text: "Удар 120% атаки, 15% HP и +35% атаки себе на 2 хода."
		},
		C054: {
			steps: [
				hit$1(1),
				buff$1("defenseUp", 2, "self"),
				buff$1("hot", 2, "self")
			],
			text: "Удар 100% атаки; +50% защиты и регенерация 6% HP на 2 хода."
		},
		C055: {
			steps: [
				hit$1(.9),
				heal$1(.15, "lowestAlly"),
				buff$1("attackUp", 2, "allAllies"),
				buff$1("defenseUp", 2, "allAllies")
			],
			text: "Удар 90% атаки, 15% HP союзнику, +35% атаки и +50% защиты всем союзникам на 2 хода."
		},
		C056: {
			steps: [hit$1(1.1), buff$1("defenseUp", 2, "self")],
			text: "Удар 110% атаки; себе +50% защиты на 2 хода."
		},
		C057: {
			steps: [
				hit$1(1.2),
				buff$1("abilityBlock", 2, "enemy"),
				buff$1("attackDown", 2, "enemy")
			],
			text: "Удар 120% атаки; цели блок способностей и −25% атаки на 2 хода."
		},
		C058: {
			steps: [hit$1(.9), buff$1("defenseUp", 2, "allAllies")],
			text: "Удар 90% атаки; всем союзникам +50% защиты на 2 хода."
		},
		C059: {
			steps: [hit$1(1.4, { direct: true }), buff$1("defenseUp", 2, "self")],
			text: "Прямой урон 140% атаки и +50% защиты себе на 2 хода."
		},
		C060: {
			steps: [
				hit$1(1),
				buff$1("attackUp", 2, "allAllies"),
				buff$1("defenseUp", 2, "allAllies"),
				heal$1(.15, "self")
			],
			text: "Удар 100% атаки, +35% атаки и +50% защиты всем союзникам на 2 хода, 15% HP себе."
		},
		C061: {
			steps: [heal$1(.15, "self"), hit$1(1)],
			text: "Лечение 15% HP себе и удар 100% атаки."
		},
		C062: {
			steps: [
				hit$1(1.1),
				buff$1("defenseUp", 2, "self"),
				buff$1("speedUp", 2, "self")
			],
			text: "Удар 110% атаки; себе +50% защиты и +25% скорости на 2 хода."
		},
		C063: {
			steps: [
				hit$1(1.2),
				buff$1("defenseUp", 2, "self"),
				buff$1("attackDown", 2, "enemy")
			],
			text: "Удар 120% атаки; себе +50% защиты, цели −25% атаки на 2 хода."
		},
		C064: {
			steps: [
				hit$1(1.2),
				buff$1("defenseUp", 2, "self"),
				heal$1(.12, "self")
			],
			text: "Удар 120% атаки, 12% HP и +50% защиты себе на 2 хода."
		},
		C065: {
			steps: [
				hit$1(1),
				buff$1("defenseUp", 3, "self"),
				buff$1("attackDown", 2, "enemy"),
				heal$1(.15, "self")
			],
			text: "Удар 100% атаки, +50% защиты себе на 3 хода, −25% атаки цели, 15% HP себе."
		},
		C066: {
			steps: [hit$1(1.1), buff$1("speedUp", 2, "self")],
			text: "Удар 110% атаки; себе +25% скорости на 2 хода."
		},
		C067: {
			steps: [hit$1(1.2), buff$1("attackDown", 2, "enemy")],
			text: "Удар 120% атаки; цели −25% атаки на 2 хода."
		},
		C068: {
			steps: [
				hit$1(1.25),
				buff$1("speedUp", 2, "self"),
				buff$1("attackUp", 2, "self")
			],
			text: "Удар 125% атаки; себе +25% скорости и +35% атаки на 2 хода."
		},
		C069: {
			steps: [roll([hit$1(1.4, { direct: true })], [hit$1(1), heal$1(.2, "self")], [
				hit$1(1),
				buff$1("attackUp", 2, "self"),
				buff$1("defenseUp", 2, "self")
			])],
			text: "1/3: прямой урон 140% атаки, или удар 100% и 20% HP себе, или удар 100% и +35% атаки с +50% защиты на 2 хода."
		},
		C070: {
			steps: [
				hit$1(1.3),
				heal$1(.12, "self"),
				buff$1("speedUp", 2, "self")
			],
			text: "Удар 130% атаки, 12% HP и +25% скорости себе на 2 хода."
		},
		C071: {
			steps: [hit$1(1.15), buff$1("attackDown", 2, "enemy")],
			text: "Удар 115% атаки; цели −25% атаки на 2 хода."
		},
		C072: {
			steps: [
				hit$1(1.15),
				buff$1("attackUp", 2, "bestAlly"),
				buff$1("defenseUp", 2, "bestAlly")
			],
			text: "Удар 115% атаки; союзнику +35% атаки и +50% защиты на 2 хода."
		},
		C073: {
			steps: [hit$1(1.4, { direct: true }), heal$1(.12, "self")],
			text: "Прямой урон 140% атаки и 12% HP себе."
		},
		C074: {
			steps: [hit$1(1.1), buff$1("attackUp", 2, "allAllies")],
			text: "Удар 110% атаки; всем союзникам +35% атаки на 2 хода."
		},
		C075: {
			steps: [
				hit$1(1.5, { direct: true }),
				heal$1(.15, "self"),
				buff$1("attackUp", 2, "self")
			],
			text: "Прямой урон 150% атаки, 15% HP и +35% атаки себе на 2 хода."
		},
		C076: {
			steps: [hit$1(1.15), buff$1("attackDown", 2, "enemy")],
			text: "Удар 115% атаки; цели −25% атаки на 2 хода."
		},
		C077: {
			steps: [
				hit$1(1.1),
				buff$1("defenseUp", 2, "self"),
				buff$1("speedUp", 2, "self")
			],
			text: "Удар 110% атаки; себе +50% защиты и +25% скорости на 2 хода."
		},
		C078: {
			steps: [
				strip("buff", "enemy"),
				hit$1(1.3),
				buff$1("attackDown", 2, "enemy")
			],
			text: "Снимает усиления с цели, наносит 130% атаки и −25% атаки на 2 хода."
		},
		C079: {
			steps: [hit$1(1.6, { direct: true })],
			text: "Прямой урон 160% атаки."
		},
		C080: {
			steps: [
				hit$1(1),
				buff$1("stun", 1, "enemy"),
				buff$1("attackDown", 2, "enemy"),
				buff$1("speedDown", 2, "enemy"),
				heal$1(.15, "self")
			],
			text: "Удар 100% атаки, оглушение цели, −25% атаки и −20% скорости на 2 хода, 15% HP себе."
		}
	};
	Object.fromEntries(CHARACTERS$1.map((character) => [character.id, character]));
	var CARDS$1 = catalog_default.cards.map((card) => {
		const spec = ABILITY_SPECS[card.id];
		const cooldown = RARITY_COOLDOWN$1[card.rarity];
		if (!spec || cooldown === void 0) throw new Error(`No v2 ability for ${card.id}`);
		return {
			id: card.id,
			characterId: card.characterId,
			characterName: card.characterName,
			name: card.name,
			rarity: card.rarity,
			ability: {
				cardId: card.id,
				name: card.name,
				rarity: card.rarity,
				cooldown,
				steps: spec.steps,
				text: spec.text
			}
		};
	});
	Object.fromEntries(CARDS$1.map((card) => [card.id, card]));
	// tools/battle-sim-v3/config.ts
	/**
	* Конфигурация экспериментальной боевой системы v3.
	*
	* Отличия от v2 (по итогам аудита):
	* - раунды вместо шкалы хода: каждая живая карта действует один раз за раунд,
	*   скорость влияет только на порядок, а не на количество действий;
	* - способности перестали быть «все с уроном»: есть лечение, щиты, усиления,
	*   ослабления, контроль и массовые эффекты;
	* - редкость карты усиливает один и тот же набор персонажа, поэтому легендарная
	*   карта всегда сильнее обычной;
	* - в команде не может быть двух карт одного персонажа (правило проверяется
	*   движком и тестами);
	* - лечение слабеет к концу боя, урон растёт — бесконечных циклов нет.
	*
	* Модуль не подключён к приложению, API или БД.
	*/
	var RULES = {
		/** Размер команды: 3 карты, все в бою одновременно. */
		teamSize: 3,
		/** Не больше двух карт одной роли: запрещает «три танка» и «три штурмовика». */
		maxPerRole: 2,
		/** Экспериментальный флаг: разрешить до двух копий одного персонажа (по умолчанию выключен). */
		allowDuplicates: false,
		/**
		* Экспериментальное правило выбора цели (по умолчанию — как решает политика).
		* Нужно, чтобы измерить, насколько вообще важен выбор цели.
		*/
		targetRule: "policy",
		/** Раундов до принудительного финала. */
		maxRounds: 10,
		/** Смягчение урона защитой: attack × K / (K + defense). */
		armorConstant: 300,
		/** Крит: шанс и множитель. */
		critChance: .12,
		critMultiplier: 1.6,
		/** «Казнь» штурмовика. */
		executeThreshold: .3,
		executeBonus: .3,
		/** «Натиск»: мягкий рост урона с 2-го раунда и резкий — с 4-го. */
		escalationStartRound: 2,
		escalationPerRound: .1,
		escalationLateRound: 4,
		escalationLatePerRound: .6,
		/** «Увядание»: с 3-го раунда лечение слабеет на 20% за раунд, но не ниже 35%. */
		healDecayStartRound: 3,
		healDecayPerRound: .2,
		healDecayFloor: .35,
		/** Ограничение щита: не больше 30% максимума HP. */
		shieldCap: .3,
		/** Длительность эффектов по умолчанию указана в картах, в раундах. */
		retributionMult: .35,
		dotPercent: .04,
		hotPercent: .05,
		/** Разброс инициативы внутри раунда: порядок не детерминирован. */
		/** Разброс инициативы в процентах: чем выше, тем меньше скорость решает бой. */
		initiativeJitter: 80,
		/** Щит хранителя на старте боя. */
		guardianShield: .12,
		/** Бонус провидца к инициативе союзника, которого он усилил. */
		/** Провидец даёт усиленному/вылеченному союзнику +8% инициативы до конца раунда. */
		seerInitiativeBonus: .08,
		/** Сколько секунд отводится на одно действие (для пересчёта в минуты). */
		secondsPerAction: 6,
		/** Бой считается «быстрым», если карта погибла раньше этого раунда. */
		burstRound: 3,
		/**
		* Экспериментальная ресурсная система способностей.
		* По умолчанию — "cooldown": обычная v3 с автоматической перезарядкой.
		* "energy" — у каждой карты своя энергия, базовая атака её копит.
		* "points" — общий запас тактических очков на команду.
		*/
		resourceMode: "cooldown",
		resource: {
			/** Энергия карты: старт, прибавка за базовую атаку, потолок. */
			energyStart: 40,
			energyGain: 40,
			energyCap: 160,
			/** Тактические очки команды: старт, прибавка за базовую атаку, потолок. */
			pointsStart: 30,
			pointsGain: 25,
			pointsCap: 200,
			/** Стоимость способности по редкости карты. */
			cost: {
				common: 60,
				uncommon: 70,
				rare: 80,
				epic: 90,
				legendary: 100
			},
			/** Прибавка энергии/очков от эффекта «Темп ↑» и потеря от «Темп ↓». */
			speedUpBonus: 15,
			/** Сколько пользы (в единицах оценки ИИ) стоит одна единица ресурса, по режимам. */
			pricePerPoint: {
				cooldown: 1,
				energy: .6,
				points: 1.2
			}
		}
	};
	var EFFECTS = {
		attackUp: {
			kind: "buff",
			name: "Атака ↑",
			atk: 1.3,
			description: "+30% атаки."
		},
		defenseUp: {
			kind: "buff",
			name: "Защита ↑",
			def: 1.4,
			description: "+40% защиты."
		},
		speedUp: {
			kind: "buff",
			name: "Темп ↑",
			spd: 1.25,
			description: "Карта ходит раньше в своей команде, способность восстанавливается на 1 быстрее."
		},
		taunt: {
			kind: "buff",
			name: "Провокация",
			description: "Противники обязаны бить эту карту базовыми атаками."
		},
		retribution: {
			kind: "buff",
			name: "Ответный удар",
			description: "Отвечает ударом на 35% атаки на одиночную атаку."
		},
		hot: {
			kind: "buff",
			name: "Регенерация",
			description: "Восстанавливает 5% HP в начале своего хода."
		},
		attackDown: {
			kind: "debuff",
			name: "Атака ↓",
			atk: .75,
			description: "−25% атаки."
		},
		defenseDown: {
			kind: "debuff",
			name: "Защита ↓",
			def: .7,
			description: "−30% защиты."
		},
		speedDown: {
			kind: "debuff",
			name: "Темп ↓",
			spd: .8,
			description: "Карта ходит позже в своей команде, способность восстанавливается на 1 медленнее."
		},
		stun: {
			kind: "debuff",
			name: "Оглушение",
			description: "Пропускает свой ход."
		},
		abilityBlock: {
			kind: "debuff",
			name: "Блок способностей",
			description: "Может только базовую атаку."
		},
		healBlock: {
			kind: "debuff",
			name: "Блок лечения",
			description: "Не получает лечения."
		},
		dot: {
			kind: "debuff",
			name: "Кровотечение",
			description: "−4% HP в начале своего хода."
		}
	};
	var ROLES = {
		striker: {
			name: "Штурмовик",
			passive: "Казнь",
			passiveText: "+30% урона по цели с HP не выше 30%."
		},
		guardian: {
			name: "Хранитель",
			passive: "Стойкость",
			passiveText: "Начинает бой со щитом на 12% максимума HP."
		},
		seer: {
			name: "Провидец",
			passive: "Резонанс",
			passiveText: "Союзник, которого он усилил или вылечил, получает +2 инициативы до конца раунда."
		}
	};
	var RARITY_COOLDOWN = {
		common: 2,
		uncommon: 2,
		rare: 3,
		epic: 3,
		legendary: 4
	};
	var hit = (mult, hits = 1, target = "enemy", direct = false) => ({
		t: "damage",
		mult,
		hits,
		target,
		direct
	});
	var heal = (pct, target = "lowestAlly") => ({
		t: "heal",
		pct,
		target
	});
	var shield = (pct, target = "self") => ({
		t: "shield",
		pct,
		target
	});
	var buff = (effect, turns, target = "self") => ({
		t: "effect",
		effect,
		turns,
		target
	});
	var debuff = (effect, turns, target = "enemy") => ({
		t: "effect",
		effect,
		turns,
		target
	});
	var dispel = (count = 1) => ({
		t: "dispel",
		count
	});
	var cleanse = (count = 1, target = "ally") => ({
		t: "cleanse",
		count,
		target
	});
	/**
	* Наборы способностей: одна и та же идея персонажа на всех редкостях,
	* с усилением от обычной к легендарной (tier 0 → 4).
	*/
	var KITS = {
		anton_mosalev: (t) => [
			hit(.58, t === 0 ? 1 : t === 1 ? 2 : 3),
			debuff("dot", t >= 3 ? 3 : 2),
			...t >= 4 ? [buff("attackUp", 2, "self")] : []
		],
		timur_golubenkov: (t) => [
			hit(1.3 + .09 * t, 1, "enemy", true),
			...t >= 3 ? [debuff("defenseDown", 2)] : [],
			...t >= 4 ? [buff("speedUp", 2, "self")] : []
		],
		gleb_kozlenko: (t) => [
			hit(1.1 + .08 * t),
			...t >= 2 ? [debuff("attackDown", 2)] : [],
			...t >= 4 ? [dispel(1)] : []
		],
		anatoly_losev: (t) => [
			hit(.55 + .05 * t, 1, "allEnemies"),
			...t >= 3 ? [debuff("dot", 2, "allEnemies")] : [],
			...t >= 4 ? [buff("attackUp", 2, "self")] : []
		],
		vanya_dyba: (t) => [
			buff("attackUp", 2, "self"),
			hit(.8 + .06 * t),
			...t >= 3 ? [buff("speedUp", 2, "self")] : [],
			...t >= 4 ? [hit(.45)] : []
		],
		arseniy_lityazhinsky: (t) => [
			hit(1.05 + .06 * t),
			debuff("attackDown", 2),
			...t >= 3 ? [debuff("defenseDown", 2)] : [],
			...t >= 2 ? [heal(.1, "self")] : []
		],
		danila_polushin: (t) => [
			buff("taunt", 1, "self"),
			hit(.6 + .04 * t),
			shield(.055 + .013 * t, "self"),
			...t >= 3 ? [heal(.08, "self")] : [],
			...t >= 4 ? [buff("retribution", 2, "self")] : []
		],
		mikhail_sokolov: (t) => [
			hit(.7 + .04 * t),
			shield(.065 + .012 * t, "allAllies"),
			...t >= 2 ? [buff("defenseUp", 2, "allAllies")] : [],
			...t >= 4 ? [cleanse(1, "allAllies")] : []
		],
		vitaly_yudkin: (t) => [
			...t >= 1 ? [debuff("stun", 1)] : [],
			debuff("attackDown", 2),
			hit(.85 + .05 * t),
			...t >= 2 ? [shield(.05, "self")] : [],
			...t >= 3 ? [debuff("speedDown", 2)] : []
		],
		anatoly_bragin: (t) => [
			hit(.85 + .05 * t),
			buff("retribution", 1, "self"),
			...t >= 3 ? [debuff("attackDown", 2)] : [],
			...t >= 4 ? [buff("defenseUp", 2, "self")] : []
		],
		nikita_bogadov: (t) => [
			hit(.7 + .03 * t),
			heal(.18 + .02 * t),
			...t >= 1 ? [buff("hot", 2, "ally")] : [],
			...t >= 3 ? [cleanse(1)] : [],
			...t >= 4 ? [buff("attackUp", 2, "ally")] : []
		],
		sergey_ilyukhin: (t) => [
			hit(.42 + .03 * t, 1, "allEnemies"),
			heal(.12 + .015 * t, "allAllies"),
			...t >= 2 ? [shield(.04, "allAllies")] : [],
			...t >= 4 ? [buff("speedUp", 2, "allAllies")] : []
		],
		nikita_yudaev: (t) => [
			buff("attackUp", 2, "allAllies"),
			hit(.55 + .03 * t),
			...t >= 2 ? [heal(.07 + .01 * t, "lowestAlly")] : [],
			...t >= 3 ? [buff("defenseUp", 2, "allAllies")] : []
		],
		sergey_feoktistov: (t) => [
			hit(.44 + .03 * t),
			debuff("attackDown", 2, t >= 3 ? "allEnemies" : "enemy"),
			...t >= 2 ? [debuff("dot", 2, t >= 3 ? "allEnemies" : "enemy")] : [],
			...t >= 4 ? [debuff("healBlock", 2)] : []
		],
		maxim_sapozhnikov: (t) => [
			dispel(1),
			hit(.75 + .05 * t),
			...t >= 3 ? [buff("attackUp", 2, "allAllies")] : [],
			...t >= 4 ? [cleanse(1, "allAllies")] : []
		],
		pavel_ilyin: (t) => [
			hit(1.05 + .1 * t),
			{
				t: "chance",
				options: [
					[heal(.18 + .02 * t)],
					[buff(t >= 3 ? "attackUp" : "hot", 2, "allAllies")],
					[debuff("attackDown", 2)]
				]
			},
			...t >= 4 ? [{
				t: "chance",
				options: [[debuff("stun", 1)], [dispel(1)]]
			}] : []
		]
	};
	var STATS = {
		anton_mosalev: {
			hp: 1042,
			attack: 135,
			defense: 45,
			speed: 110
		},
		timur_golubenkov: {
			hp: 1056,
			attack: 143,
			defense: 42,
			speed: 112
		},
		gleb_kozlenko: {
			hp: 1065,
			attack: 139,
			defense: 48,
			speed: 106
		},
		anatoly_losev: {
			hp: 1025,
			attack: 123,
			defense: 50,
			speed: 108
		},
		vanya_dyba: {
			hp: 1083,
			attack: 126,
			defense: 52,
			speed: 105
		},
		arseniy_lityazhinsky: {
			hp: 1109,
			attack: 132,
			defense: 54,
			speed: 104
		},
		danila_polushin: {
			hp: 1030,
			attack: 89,
			defense: 72,
			speed: 98
		},
		mikhail_sokolov: {
			hp: 989,
			attack: 88,
			defense: 68,
			speed: 100
		},
		vitaly_yudkin: {
			hp: 1046,
			attack: 105,
			defense: 66,
			speed: 101
		},
		anatoly_bragin: {
			hp: 1185,
			attack: 130,
			defense: 67,
			speed: 99
		},
		nikita_bogadov: {
			hp: 1137,
			attack: 130,
			defense: 60,
			speed: 103
		},
		sergey_ilyukhin: {
			hp: 1139,
			attack: 124,
			defense: 62,
			speed: 101
		},
		nikita_yudaev: {
			hp: 1105,
			attack: 122,
			defense: 58,
			speed: 102
		},
		sergey_feoktistov: {
			hp: 1013,
			attack: 109,
			defense: 56,
			speed: 105
		},
		maxim_sapozhnikov: {
			hp: 1114,
			attack: 127,
			defense: 57,
			speed: 104
		},
		pavel_ilyin: {
			hp: 1064,
			attack: 126,
			defense: 55,
			speed: 107
		}
	};
	var CHARACTERS = [
		{
			id: "anton_mosalev",
			name: "Антон Мосалев",
			role: "striker",
			basicName: "Панч",
			basicSteps: [hit(1)]
		},
		{
			id: "timur_golubenkov",
			name: "Тимур Голубёнков",
			role: "striker",
			basicName: "Рефлекс",
			basicSteps: [hit(1)]
		},
		{
			id: "gleb_kozlenko",
			name: "Глеб Козленко",
			role: "striker",
			basicName: "Нашёл дешевле",
			basicSteps: [hit(1)]
		},
		{
			id: "anatoly_losev",
			name: "Анатолий Лосев",
			role: "striker",
			basicName: "Бита",
			basicSteps: [hit(1)]
		},
		{
			id: "vanya_dyba",
			name: "Ваня Дыба",
			role: "striker",
			basicName: "Импров",
			basicSteps: [hit(1)]
		},
		{
			id: "arseniy_lityazhinsky",
			name: "Арсений Литяжинский",
			role: "striker",
			basicName: "Питч",
			basicSteps: [hit(1)]
		},
		{
			id: "danila_polushin",
			name: "Данила Полушин",
			role: "guardian",
			basicName: "Таран",
			basicSteps: [hit(1)]
		},
		{
			id: "mikhail_sokolov",
			name: "Михаил Соколов",
			role: "guardian",
			basicName: "Патч",
			basicSteps: [hit(1)]
		},
		{
			id: "vitaly_yudkin",
			name: "Виталий Юдкин (Депутат)",
			role: "guardian",
			basicName: "Слово",
			basicSteps: [hit(1)]
		},
		{
			id: "anatoly_bragin",
			name: "Анатолий Брагин",
			role: "guardian",
			basicName: "По одной",
			basicSteps: [hit(1)]
		},
		{
			id: "nikita_bogadov",
			name: "Никита Богадов (Бага)",
			role: "seer",
			basicName: "Напиток",
			basicSteps: [hit(.95)]
		},
		{
			id: "sergey_ilyukhin",
			name: "Сергей Ильюхин",
			role: "seer",
			basicName: "Водички",
			basicSteps: [hit(.95)]
		},
		{
			id: "nikita_yudaev",
			name: "Никита Юдаев",
			role: "seer",
			basicName: "Стафло под рукой",
			basicSteps: [hit(.95)]
		},
		{
			id: "sergey_feoktistov",
			name: "Сергей Феоктистов",
			role: "seer",
			basicName: "Реплика в чат",
			basicSteps: [hit(.95)]
		},
		{
			id: "maxim_sapozhnikov",
			name: "Максим Сапожников",
			role: "seer",
			basicName: "Приказ",
			basicSteps: [hit(.95)]
		},
		{
			id: "pavel_ilyin",
			name: "Павел Ильин",
			role: "seer",
			basicName: "Ставка",
			basicSteps: [hit(.95)]
		}
	].map((meta) => ({
		...meta,
		...STATS[meta.id],
		kit: KITS[meta.id]
	}));
	var CHARACTER_BY_ID = Object.fromEntries(CHARACTERS.map((character) => [character.id, character]));
	var RARITIES = [
		"common",
		"uncommon",
		"rare",
		"epic",
		"legendary"
	];
	function describeStep(step) {
		switch (step.t) {
			case "damage": {
				const pct = Math.round(step.mult * 100);
				const area = step.target === "allEnemies" ? " всем противникам" : "";
				return `удар ${pct}% атаки${step.hits > 1 ? `, ${step.hits} раза` : ""}${area}${step.direct ? " (прямой, игнорирует защиту)" : ""}`;
			}
			case "heal": return `лечение ${Math.round(step.pct * 100)}% HP${step.target === "allAllies" ? " всей команде" : step.target === "self" ? " себе" : " союзнику"}`;
			case "shield": return `щит ${Math.round(step.pct * 100)}% HP${step.target === "allAllies" ? " всей команде" : step.target === "self" ? " себе" : " союзнику"}`;
			case "effect": {
				const effect = EFFECTS[step.effect];
				const target = step.target === "allEnemies" ? " всем противникам" : step.target === "allAllies" ? " всей команде" : "";
				return `${effect.name.toLowerCase()}${target} на ${step.turns} ${step.turns === 1 ? "раунд" : "раунда"}`;
			}
			case "cleanse": return `снятие ${step.count} ослабления${step.target === "allAllies" ? " с команды" : " с союзника"}`;
			case "dispel": return `снятие ${step.count} усиления с цели`;
			case "chance": return `один из трёх исходов (${step.options.map((option) => option.map(describeStep).join(", ")).join(" / ")})`;
		}
	}
	function describeAbility(steps) {
		const text = steps.map(describeStep).join("; ");
		return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
	}
	function cardNameV2(characterId, rarity) {
		var _card$name;
		const card = CARDS$1.find((candidate) => candidate.characterId === characterId && candidate.rarity === rarity);
		return (_card$name = card === null || card === void 0 ? void 0 : card.name) !== null && _card$name !== void 0 ? _card$name : `${characterId}-${rarity}`;
	}
	function cardId(characterId, rarity) {
		return `v3:${characterId}:${rarity}`;
	}
	var CARDS = CHARACTERS.flatMap((character) => RARITIES.map((rarity, tier) => {
		const steps = character.kit(tier);
		return {
			id: cardId(character.id, rarity),
			characterId: character.id,
			name: cardNameV2(character.id, rarity),
			rarity,
			ability: {
				cardId: cardId(character.id, rarity),
				name: cardNameV2(character.id, rarity),
				rarity,
				cooldown: RARITY_COOLDOWN[rarity],
				steps,
				text: describeAbility(steps)
			}
		};
	}));
	var CARD_BY_ID = Object.fromEntries(CARDS.map((card) => [card.id, card]));
	/** Карты персонажа по редкости: удобно для команды и тестов. */
	function cardOf(characterId, rarity = "legendary") {
		const card = CARDS.find((candidate) => candidate.characterId === characterId && candidate.rarity === rarity);
		if (!card) throw new Error(`Unknown card ${characterId}/${rarity}`);
		return card;
	}
	// tools/battle-sim-v3/engine.ts
	/**
	* Движок экспериментальной боевой системы v3.
	*
	* Бой идёт раундами: каждая живая карта действует один раз за раунд,
	* порядок задаёт инициатива (скорость + небольшой разброс). Скорость больше
	* не даёт лишних действий — она лишь решает, кто ходит раньше.
	*
	* Способности бывают уроном, лечением, щитами, усилениями, ослаблениями
	* и контролем; решение «базовая атака или способность» принимается по
	* полезности, поэтому ИИ умеет отказываться от способности.
	*
	* Модуль изолирован: не подключён к приложению, API или базе.
	*/
	function createRng(seed) {
		let state = typeof seed === "number" ? seed >>> 0 : hashSeed(seed);
		if (state === 0) state = 0x9e3779b9;
		return () => {
			state = state + 0x6d2b79f5 >>> 0;
			let t = state;
			t = Math.imul(t ^ t >>> 15, t | 1);
			t ^= t + Math.imul(t ^ t >>> 7, t | 61);
			return ((t ^ t >>> 14) >>> 0) / 4294967296;
		};
	}
	function hashSeed(seed) {
		let hash = 0x811c9dc5;
		for (let index = 0; index < seed.length; index++) {
			hash ^= seed.charCodeAt(index);
			hash = Math.imul(hash, 16777619);
		}
		return hash >>> 0;
	}
	var POLICIES = {
		balanced: {
			damage: 1,
			heal: 1,
			shield: 1,
			buff: 1,
			debuff: 1,
			cleanse: 1,
			dispel: 1
		},
		aggressive: {
			damage: 1.7,
			heal: .5,
			shield: .5,
			buff: .6,
			debuff: .6,
			cleanse: .5,
			dispel: .8
		},
		support: {
			damage: .7,
			heal: 1.8,
			shield: 1.6,
			buff: 1.3,
			debuff: .7,
			cleanse: 1.6,
			dispel: .8
		},
		control: {
			damage: .8,
			heal: .8,
			shield: .8,
			buff: .8,
			debuff: 1.9,
			cleanse: 1,
			dispel: 1.6
		},
		random: {
			damage: 1,
			heal: 1,
			shield: 1,
			buff: 1,
			debuff: 1,
			cleanse: 1,
			dispel: 1
		},
		planner: {
			damage: 1,
			heal: 1,
			shield: 1,
			buff: 1,
			debuff: 1,
			cleanse: 1,
			dispel: 1
		},
		resource: {
			damage: 1,
			heal: 1,
			shield: 1,
			buff: 1,
			debuff: 1,
			cleanse: 1,
			dispel: 1
		}
	};
	var emptyStats = () => ({
		turns: 0,
		basicUses: 0,
		specialUses: 0,
		skipped: 0,
		damageDealt: 0,
		damageTaken: 0,
		healingDone: 0,
		shieldGiven: 0,
		kills: 0,
		deaths: 0,
		effectsApplied: 0,
		cleanses: 0,
		dispels: 0,
		specialOffers: 0,
		closeCalls: 0
	});
	/**
	* Правила команды:
	* 1. один персонаж — одна карта, независимо от редкости;
	* 2. не больше двух карт одной роли.
	*/
	function assertUniqueCharacters(team) {
		if (team.length !== RULES.teamSize) throw new Error(`В команде ${team.length} карт, нужно ${RULES.teamSize}`);
		const seen = {};
		const roles = {};
		for (const spec of team) {
			var _seen$spec$characterI, _roles$role;
			const copies = ((_seen$spec$characterI = seen[spec.characterId]) !== null && _seen$spec$characterI !== void 0 ? _seen$spec$characterI : 0) + 1;
			if (copies > (RULES.allowDuplicates ? 2 : 1)) throw new Error(`Персонаж ${spec.characterId} уже есть в команде: одна карта на персонажа`);
			seen[spec.characterId] = copies;
			const role = CHARACTER_BY_ID[spec.characterId].role;
			roles[role] = ((_roles$role = roles[role]) !== null && _roles$role !== void 0 ? _roles$role : 0) + 1;
			if (roles[role] > RULES.maxPerRole) throw new Error(`В команде больше ${RULES.maxPerRole} карт роли ${role}`);
		}
	}
	function makeFighter(spec, side, uid, policy) {
		const character = CHARACTER_BY_ID[spec.characterId];
		const card = CARD_BY_ID[spec.cardId];
		if (!character) throw new Error(`Unknown character ${spec.characterId}`);
		if (!card) throw new Error(`Unknown card ${spec.cardId}`);
		if (card.characterId !== spec.characterId) throw new Error(`Card ${card.id} does not belong to ${spec.characterId}`);
		const basic = {
			cardId: `basic:${character.id}`,
			name: character.basicName,
			rarity: "basic",
			cooldown: 0,
			steps: character.basicSteps,
			text: "Базовая атака."
		};
		return {
			uid,
			side,
			characterId: character.id,
			cardId: card.id,
			name: character.name,
			role: character.role,
			maxHp: character.hp,
			hp: character.hp,
			shield: character.role === "guardian" ? Math.round(character.hp * RULES.guardianShield) : 0,
			attack: character.attack,
			defense: character.defense,
			speed: character.speed,
			alive: true,
			cooldown: 0,
			effects: [],
			nextRoundSpeed: 1,
			meter: 0,
			energy: RULES.resource.energyStart,
			basic,
			special: card.ability,
			stats: emptyStats(),
			policy
		};
	}
	function hasEffect(fighter, id) {
		return fighter.effects.some((effect) => effect.id === id);
	}
	function effectStat(fighter, stat) {
		let multiplier = 1;
		for (const effect of fighter.effects) {
			const value = EFFECTS[effect.id][stat];
			if (value) multiplier *= value;
		}
		return multiplier;
	}
	function effectiveAttack(fighter) {
		return fighter.attack * effectStat(fighter, "atk");
	}
	function effectiveDefense(fighter) {
		return fighter.defense * effectStat(fighter, "def");
	}
	function effectiveSpeed(fighter) {
		return fighter.speed * effectStat(fighter, "spd") * fighter.nextRoundSpeed;
	}
	function aliveAllies(battle, fighter) {
		return battle.teams[fighter.side].filter((unit) => unit.alive);
	}
	function aliveEnemies(battle, fighter) {
		return battle.teams[fighter.side === 0 ? 1 : 0].filter((unit) => unit.alive);
	}
	function legalTargets(battle, fighter, ignoreTaunt) {
		const enemies = aliveEnemies(battle, fighter);
		if (ignoreTaunt) return enemies;
		const taunting = enemies.filter((enemy) => hasEffect(enemy, "taunt"));
		return taunting.length > 0 ? taunting : enemies;
	}
	function lowestHpAlly(battle, fighter) {
		return aliveAllies(battle, fighter).slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.hp - b.hp)[0];
	}
	function escalationMultiplier(round) {
		const early = RULES.escalationPerRound * Math.min(round - RULES.escalationStartRound + 1, RULES.escalationLateRound - RULES.escalationStartRound);
		const late = RULES.escalationLatePerRound * Math.max(0, round - RULES.escalationLateRound + 1);
		return 1 + Math.max(0, early) + late;
	}
	function healMultiplier(round) {
		const decay = Math.max(0, round - RULES.healDecayStartRound + 1) * RULES.healDecayPerRound;
		return Math.max(RULES.healDecayFloor, 1 - decay);
	}
	function addEffect(battle, actor, target, id, turns) {
		if (!target.alive) return;
		const duration = turns;
		const existing = target.effects.find((effect) => effect.id === id);
		if (existing) {
			existing.turns = Math.max(existing.turns, duration);
			existing.appliedRound = battle.round;
		} else target.effects.push({
			id,
			turns: duration,
			appliedRound: battle.round
		});
		if (battle.resourceMode === "cooldown") {
			if (id === "speedUp") target.cooldown = Math.max(0, target.cooldown - 1);
			if (id === "speedDown") target.cooldown = Math.min(9, target.cooldown + 1);
		} else if (battle.resourceMode === "energy") {
			if (id === "speedUp") target.energy = Math.min(RULES.resource.energyCap, target.energy + RULES.resource.speedUpBonus);
			if (id === "speedDown") target.energy = Math.max(0, target.energy - RULES.resource.speedUpBonus);
		} else if (battle.resourceMode === "points") {
			const side = target.side;
			if (id === "speedUp") battle.points[side] = Math.min(RULES.resource.pointsCap, battle.points[side] + RULES.resource.speedUpBonus);
			if (id === "speedDown") battle.points[side] = Math.max(0, battle.points[side] - RULES.resource.speedUpBonus);
		}
		if (actor) actor.stats.effectsApplied += 1;
	}
	function addShield(battle, actor, target, pct) {
		if (!target.alive) return;
		const amount = Math.round(target.maxHp * pct);
		const cap = Math.round(target.maxHp * RULES.shieldCap);
		const next = Math.min(cap, target.shield + amount);
		if (actor) actor.stats.shieldGiven += next - target.shield;
		target.shield = next;
	}
	function healTarget(battle, actor, target, pct) {
		if (!target.alive || hasEffect(target, "healBlock")) return;
		const amount = Math.min(Math.round(target.maxHp * pct * healMultiplier(battle.round)), target.maxHp - target.hp);
		if (amount <= 0) return;
		target.hp += amount;
		if (actor) actor.stats.healingDone += amount;
		if (actor && actor.role === "seer" && actor.uid !== target.uid) target.nextRoundSpeed = Math.max(target.nextRoundSpeed, 1 + RULES.seerInitiativeBonus);
	}
	function applyDamage(battle, source, target, amount) {
		if (!target.alive || amount <= 0) return;
		let remaining = amount;
		if (target.shield > 0) {
			const absorbed = Math.min(target.shield, remaining);
			target.shield -= absorbed;
			remaining -= absorbed;
		}
		const dealt = Math.min(target.hp, remaining);
		if (dealt > 0) target.hp -= dealt;
		target.stats.damageTaken += amount;
		if (source) source.stats.damageDealt += amount;
		battle.maxHit = Math.max(battle.maxHit, amount);
		if (target.hp <= 0) {
			target.hp = 0;
			target.alive = false;
			target.stats.deaths = 1;
			battle.deaths += 1;
			if (battle.firstDeathRound === null) {
				battle.firstDeathRound = battle.round;
				battle.firstDeathSide = target.side;
			}
			if (source) source.stats.kills += 1;
		}
	}
	function resolveHit(battle, actor, target, mult, direct, singleTarget) {
		if (!target.alive) return 0;
		let damage = effectiveAttack(actor) * mult;
		if (!direct) damage *= RULES.armorConstant / (RULES.armorConstant + effectiveDefense(target));
		if (actor.role === "striker" && target.hp / target.maxHp <= RULES.executeThreshold) damage *= 1 + RULES.executeBonus;
		if (!direct && battle.rng() < RULES.critChance) damage *= RULES.critMultiplier;
		damage *= escalationMultiplier(battle.round);
		const rounded = Math.max(1, Math.round(damage));
		applyDamage(battle, actor, target, rounded);
		if (singleTarget && target.alive && hasEffect(target, "retribution") && actor.alive) resolveHit(battle, target, actor, RULES.retributionMult, false, false);
		return rounded;
	}
	function removeEffects(target, kind, count) {
		const removed = target.effects.filter((effect) => EFFECTS[effect.id].kind === kind).slice(0, count).map((effect) => effect.id);
		target.effects = target.effects.filter((effect) => !removed.includes(effect.id));
		return removed.length;
	}
	function stepTargets(battle, actor, step) {
		switch (step.target) {
			case "self": return [actor];
			case "allAllies": return aliveAllies(battle, actor);
			case "ally":
			case "lowestAlly": {
				const ally = lowestHpAlly(battle, actor);
				return ally ? [ally] : [];
			}
			case "allEnemies": return aliveEnemies(battle, actor);
			case "enemy": return legalTargets(battle, actor, true).slice(0, 1);
		}
	}
	function applySteps(battle, actor, steps, target, special) {
		for (const step of steps) {
			if (battle.winner !== null) return;
			if (step.t === "chance") {
				applySteps(battle, actor, step.options[Math.floor(battle.rng() * step.options.length)], target, special);
				continue;
			}
			if (step.t === "damage") {
				const targets = step.target === "allEnemies" ? aliveEnemies(battle, actor) : (() => {
					const legal = legalTargets(battle, actor, special);
					const chosen = target && legal.some((unit) => unit.uid === target.uid) ? target : legal[0];
					return chosen ? [chosen] : [];
				})();
				for (const enemy of targets) for (let index = 0; index < step.hits; index++) {
					var _step$direct;
					if (!enemy.alive) break;
					resolveHit(battle, actor, enemy, step.mult, (_step$direct = step.direct) !== null && _step$direct !== void 0 ? _step$direct : false, step.target === "enemy");
				}
				continue;
			}
			if (step.t === "dispel") {
				const legal = legalTargets(battle, actor, true);
				const chosen = target && legal.some((unit) => unit.uid === target.uid) ? target : legal[0];
				if (chosen) {
					const removed = removeEffects(chosen, "buff", step.count);
					actor.stats.dispels += removed;
				}
				continue;
			}
			if (step.t === "cleanse") {
				const targets = step.target === "allAllies" ? aliveAllies(battle, actor) : target && target.alive ? [target] : aliveAllies(battle, actor);
				for (const ally of targets) actor.stats.cleanses += removeEffects(ally, "debuff", step.count);
				continue;
			}
			const targets = stepTargets(battle, actor, step);
			if (step.t === "heal") for (const ally of targets) healTarget(battle, actor, ally, step.pct);
			else if (step.t === "shield") for (const ally of targets) addShield(battle, actor, ally, step.pct);
			else if (step.t === "effect") for (const unit of targets) {
				addEffect(battle, actor, unit, step.effect, step.turns);
				if (actor.role === "seer" && EFFECTS[step.effect].kind === "buff" && unit.uid !== actor.uid) unit.nextRoundSpeed = Math.max(unit.nextRoundSpeed, 1 + RULES.seerInitiativeBonus);
			}
		}
	}
	function estimateDamage(actor, target, mult, direct) {
		let damage = effectiveAttack(actor) * mult;
		if (!direct) damage *= RULES.armorConstant / (RULES.armorConstant + effectiveDefense(target));
		if (actor.role === "striker" && target.hp / target.maxHp <= RULES.executeThreshold) damage *= 1 + RULES.executeBonus;
		return damage;
	}
	var EFFECT_VALUE = {
		attackUp: 60,
		defenseUp: 55,
		speedUp: 35,
		taunt: 45,
		retribution: 50,
		hot: 30,
		attackDown: 55,
		defenseDown: 45,
		speedDown: 25,
		stun: 130,
		abilityBlock: 75,
		healBlock: 45,
		dot: 40
	};
	function stepUtility(battle, actor, step, target, weights) {
		switch (step.t) {
			case "damage": {
				const legal = step.target === "allEnemies" ? aliveEnemies(battle, actor) : (() => {
					const targets = legalTargets(battle, actor, true);
					const chosen = target && targets.some((unit) => unit.uid === target.uid) ? target : targets[0];
					return chosen ? [chosen] : [];
				})();
				let total = 0;
				for (const enemy of legal) {
					var _step$direct2;
					const totalDamage = estimateDamage(actor, enemy, step.mult, (_step$direct2 = step.direct) !== null && _step$direct2 !== void 0 ? _step$direct2 : false) * step.hits * (1 + RULES.critChance * (RULES.critMultiplier - 1));
					const effective = Math.min(totalDamage, enemy.hp + enemy.shield);
					const kill = totalDamage >= enemy.hp + enemy.shield ? 1.8 : 1;
					total += effective * kill;
				}
				return total * weights.damage;
			}
			case "heal": {
				const targets = stepTargets(battle, actor, step);
				let total = 0;
				for (const ally of targets) {
					if (hasEffect(ally, "healBlock")) continue;
					total += Math.min(ally.maxHp * step.pct * healMultiplier(battle.round), ally.maxHp - ally.hp) * weights.heal;
				}
				return total;
			}
			case "shield": {
				const targets = stepTargets(battle, actor, step);
				let total = 0;
				for (const ally of targets) {
					const room = Math.round(ally.maxHp * RULES.shieldCap) - ally.shield;
					total += Math.max(0, Math.min(room, ally.maxHp * step.pct)) * weights.shield;
				}
				return total;
			}
			case "effect": {
				const targets = stepTargets(battle, actor, step);
				const effect = EFFECTS[step.effect];
				const value = EFFECT_VALUE[step.effect] * Math.min(step.turns, 3) * (effect.kind === "buff" ? weights.buff : weights.debuff);
				let total = 0;
				for (const unit of targets) if (hasEffect(unit, step.effect)) total += value * .25;
				else if (step.effect === "stun" && unit.role === "guardian") total += value * 1.1;
				else total += value;
				return total;
			}
			case "cleanse": {
				const targets = step.target === "allAllies" ? aliveAllies(battle, actor) : target ? [target] : aliveAllies(battle, actor);
				let total = 0;
				for (const ally of targets) {
					const debuffs = ally.effects.filter((effect) => EFFECTS[effect.id].kind === "debuff").length;
					total += Math.min(debuffs, step.count) * 70 * weights.cleanse;
				}
				return total;
			}
			case "dispel": {
				const legal = legalTargets(battle, actor, true);
				const chosen = target && legal.some((unit) => unit.uid === target.uid) ? target : legal[0];
				if (!chosen) return 0;
				const buffs = chosen.effects.filter((effect) => EFFECTS[effect.id].kind === "buff").length;
				return Math.min(buffs, step.count) * 60 * weights.dispel;
			}
			case "chance": return step.options.reduce((sum, option) => sum + stepsUtility(battle, actor, option, target, weights), 0) / step.options.length;
		}
	}
	function stepsUtility(battle, actor, steps, target, weights) {
		return steps.reduce((sum, step) => sum + stepUtility(battle, actor, step, target, weights), 0);
	}
	function chooseTarget(battle, actor, ignoreTaunt, policy) {
		var _battle$targetRules$a, _battle$targetRules;
		const enemies = legalTargets(battle, actor, ignoreTaunt);
		if (enemies.length === 0) return void 0;
		const rule = (_battle$targetRules$a = (_battle$targetRules = battle.targetRules) === null || _battle$targetRules === void 0 ? void 0 : _battle$targetRules[actor.side]) !== null && _battle$targetRules$a !== void 0 ? _battle$targetRules$a : RULES.targetRule;
		if (rule !== "policy") {
			if (rule === "random") return enemies[Math.floor(battle.rng() * enemies.length)];
			if (rule === "weakestHp") return enemies.slice().sort((a, b) => a.hp - b.hp)[0];
			if (rule === "strongestAttack") return enemies.slice().sort((a, b) => effectiveAttack(b) - effectiveAttack(a))[0];
		}
		if (policy === "random") return enemies[Math.floor(battle.rng() * enemies.length)];
		if (policy === "control") return enemies.slice().sort((a, b) => effectiveAttack(b) - effectiveAttack(a) || a.hp - b.hp)[0];
		if (policy === "aggressive") return enemies.slice().sort((a, b) => a.hp - b.hp || a.hp / a.maxHp - b.hp / b.maxHp)[0];
		return enemies.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp || a.hp - b.hp)[0];
	}
	var decisionRecorder = null;
	var plannerRecorder = null;
	function categoryUtilities(battle, actor, steps, target, weights) {
		const result = {};
		for (const step of steps) {
			var _result$step$t;
			if (step.t === "chance") {
				const options = step.options.map((option) => categoryUtilities(battle, actor, option, target, weights));
				const keys = new Set(options.flatMap((option) => Object.keys(option)));
				for (const key of keys) {
					var _result$key;
					const average = options.reduce((sum, option) => {
						var _option$key;
						return sum + ((_option$key = option[key]) !== null && _option$key !== void 0 ? _option$key : 0);
					}, 0) / options.length;
					result[key] = ((_result$key = result[key]) !== null && _result$key !== void 0 ? _result$key : 0) + average;
				}
				continue;
			}
			const value = stepUtility(battle, actor, step, target, weights);
			result[step.t] = ((_result$step$t = result[step.t]) !== null && _result$step$t !== void 0 ? _result$step$t : 0) + value;
		}
		return result;
	}
	/** Стоимость способности: 0 у базовой атаки, иначе по редкости карты. */
	function abilityCost(ability) {
		var _table$ability$rarity;
		if (ability.rarity === "basic") return 0;
		const table = RULES.resource.cost;
		return (_table$ability$rarity = table[ability.rarity]) !== null && _table$ability$rarity !== void 0 ? _table$ability$rarity : table.legendary;
	}
	/** Может ли карта применить способность в текущей модели оплаты. */
	function canUseSpecial(battle, actor) {
		if (hasEffect(actor, "abilityBlock")) return false;
		if (battle.resourceMode === "cooldown") return actor.cooldown === 0;
		const cost = abilityCost(actor.special);
		if (battle.resourceMode === "energy") return actor.energy >= cost;
		return battle.points[actor.side] >= cost;
	}
	/** Сколько ресурса карта/команда получит за базовую атаку. */
	function basicGain(battle) {
		return battle.resourceMode === "energy" ? RULES.resource.energyGain : RULES.resource.pointsGain;
	}
	/** Текущий ресурс стороны: у «энергии» — свой у каждой карты, у «очков» — общий. */
	function sideResource(battle, side) {
		if (battle.resourceMode === "points") return battle.points[side];
		return battle.teams[side].filter((fighter) => fighter.alive).reduce((sum, fighter) => sum + fighter.energy, 0);
	}
	function gainResource(battle, actor, amount = basicGain(battle)) {
		if (battle.resourceMode === "energy") {
			const next = Math.min(RULES.resource.energyCap, actor.energy + amount);
			battle.resourceWasted[actor.side] += next - actor.energy < amount ? amount - (next - actor.energy) : 0;
			actor.energy = next;
		} else if (battle.resourceMode === "points") {
			const next = Math.min(RULES.resource.pointsCap, battle.points[actor.side] + amount);
			battle.resourceWasted[actor.side] += next - battle.points[actor.side] < amount ? amount - (next - battle.points[actor.side]) : 0;
			battle.points[actor.side] = next;
		}
	}
	function spendResource(battle, actor) {
		const cost = abilityCost(actor.special);
		if (battle.resourceMode === "energy") actor.energy = Math.max(0, actor.energy - cost);
		else if (battle.resourceMode === "points") battle.points[actor.side] = Math.max(0, battle.points[actor.side] - cost);
	}
	function chooseAction(battle, actor) {
		if (actor.policy === "planner") return plannerDecision(battle, actor);
		if (actor.policy === "resource") return resourceDecision(battle, actor);
		const weights = POLICIES[actor.policy];
		const canSpecial = canUseSpecial(battle, actor);
		const target = chooseTarget(battle, actor, false, actor.policy);
		const basicUtility = stepsUtility(battle, actor, actor.basic.steps, target, weights);
		const basic = {
			ability: actor.basic,
			special: false,
			target
		};
		if (!canSpecial) return basic;
		if (actor.policy === "random" && battle.rng() < .5) {
			if (decisionRecorder) decisionRecorder({
				characterId: actor.characterId,
				cardId: actor.cardId,
				round: battle.round,
				hpShare: actor.hp / actor.maxHp,
				basicUtility,
				specialUtility: stepsUtility(battle, actor, actor.special.steps, target, weights),
				categories: {},
				side: actor.side,
				targetName: target === null || target === void 0 ? void 0 : target.name,
				targetHpShare: target ? target.hp / target.maxHp : void 0,
				chosenSpecial: false
			});
			return basic;
		}
		const specialTarget = chooseTarget(battle, actor, true, actor.policy);
		const specialUtility = stepsUtility(battle, actor, actor.special.steps, specialTarget, weights);
		actor.stats.specialOffers += 1;
		const scale = Math.max(1, Math.abs(basicUtility), Math.abs(specialUtility));
		if (Math.abs(specialUtility - basicUtility) / scale <= .1) actor.stats.closeCalls += 1;
		const chosenSpecial = specialUtility > 0 && specialUtility >= basicUtility * 1.05;
		const shownTarget = chosenSpecial ? specialTarget : target;
		if (decisionRecorder) decisionRecorder({
			characterId: actor.characterId,
			cardId: actor.cardId,
			round: battle.round,
			hpShare: actor.hp / actor.maxHp,
			basicUtility,
			specialUtility,
			categories: categoryUtilities(battle, actor, actor.special.steps, specialTarget, weights),
			targetOptions: legalTargets(battle, actor, true).map((enemy) => ({
				uid: enemy.uid,
				name: enemy.name,
				utility: stepsUtility(battle, actor, actor.special.steps, enemy, weights)
			})),
			resource: battle.resourceMode === "cooldown" ? void 0 : battle.resourceMode === "points" ? battle.points[actor.side] : actor.energy,
			cost: battle.resourceMode === "cooldown" ? void 0 : abilityCost(actor.special),
			side: actor.side,
			targetName: shownTarget === null || shownTarget === void 0 ? void 0 : shownTarget.name,
			targetHpShare: shownTarget ? shownTarget.hp / shownTarget.maxHp : void 0,
			chosenSpecial
		});
		if (specialUtility <= 0) return basic;
		if (specialUtility < basicUtility * 1.05) return basic;
		return {
			ability: actor.special,
			special: true,
			target: specialTarget
		};
	}
	function tickStartOfTurn(battle, actor) {
		if (hasEffect(actor, "dot")) applyDamage(battle, null, actor, Math.max(1, Math.round(actor.maxHp * RULES.dotPercent)));
		if (hasEffect(actor, "hot")) healTarget(battle, null, actor, RULES.hotPercent);
	}
	/** Начало хода: оглушение, тики кровотечения/регенерации. false — ход потрачен. */
	function beginTurn(battle, actor) {
		actor.stats.turns += 1;
		if (hasEffect(actor, "stun")) {
			actor.effects = actor.effects.filter((effect) => effect.id !== "stun");
			actor.stats.skipped += 1;
			return false;
		}
		tickStartOfTurn(battle, actor);
		if (!actor.alive) {
			checkBattleEnd(battle);
			return false;
		}
		return true;
	}
	function resolveDecision(battle, actor, decision) {
		applySteps(battle, actor, decision.ability.steps, decision.target, decision.special);
		if (decision.special) {
			actor.stats.specialUses += 1;
			if (battle.resourceMode === "cooldown") actor.cooldown = decision.ability.cooldown;
			else spendResource(battle, actor);
		} else {
			actor.stats.basicUses += 1;
			if (battle.resourceMode === "cooldown") actor.cooldown = Math.max(0, actor.cooldown - 1);
			else gainResource(battle, actor);
		}
		checkBattleEnd(battle);
	}
	function checkBattleEnd(battle) {
		if (battle.winner !== null) return;
		const aliveA = battle.teams[0].filter((fighter) => fighter.alive).length;
		const aliveB = battle.teams[1].filter((fighter) => fighter.alive).length;
		if (aliveA === 0 && aliveB === 0) {
			battle.winner = "draw";
			battle.endedBy = "wipe";
		} else if (aliveA === 0) {
			battle.winner = 1;
			battle.endedBy = "wipe";
		} else if (aliveB === 0) {
			battle.winner = 0;
			battle.endedBy = "wipe";
		}
	}
	function endOfRound(battle) {
		for (const fighter of [...battle.teams[0], ...battle.teams[1]]) {
			if (!fighter.alive) continue;
			fighter.effects = fighter.effects.map((effect) => effect.appliedRound < battle.round ? {
				...effect,
				turns: effect.turns - 1
			} : effect).filter((effect) => effect.turns > 0);
		}
	}
	function totalHp(team) {
		return team.reduce((sum, fighter) => sum + fighter.hp + fighter.shield, 0);
	}
	function totalMaxHp(team) {
		return team.reduce((sum, fighter) => sum + fighter.maxHp, 0);
	}
	function createBattleState(teamA, teamB, rng, options = {}) {
		var _options$policies, _options$resourceMode;
		assertUniqueCharacters(teamA);
		assertUniqueCharacters(teamB);
		const policies = (_options$policies = options.policies) !== null && _options$policies !== void 0 ? _options$policies : ["balanced", "balanced"];
		const build = (spec, side, index) => {
			var _options$speedBias;
			const fighter = makeFighter(spec, side, `${side}-${index}`, policies[side]);
			const bias = (_options$speedBias = options.speedBias) === null || _options$speedBias === void 0 ? void 0 : _options$speedBias[side];
			if (bias && bias !== 1) fighter.speed = Math.round(fighter.speed * bias);
			return fighter;
		};
		return {
			rng,
			teams: [teamA.map((spec, index) => build(spec, 0, index)), teamB.map((spec, index) => build(spec, 1, index))],
			round: 0,
			actions: 0,
			winner: null,
			endedBy: null,
			deaths: 0,
			firstDeathRound: null,
			maxHit: 0,
			targetRules: options.targetRules,
			resourceMode: (_options$resourceMode = options.resourceMode) !== null && _options$resourceMode !== void 0 ? _options$resourceMode : RULES.resourceMode,
			points: [RULES.resource.pointsStart, RULES.resource.pointsStart],
			firstDeathSide: null,
			resourceWasted: [0, 0]
		};
	}
	/** Порядок хода в раундной модели: стороны чередуются по слотам. */
	function roundOrder(battle) {
		const noise = () => (battle.rng() * 2 - 1) * (RULES.initiativeJitter / 100);
		const initiative = (fighter) => effectiveSpeed(fighter) * (1 + noise());
		const sorted = [0, 1].map((side) => battle.teams[side].filter((fighter) => fighter.alive).map((fighter) => ({
			fighter,
			initiative: initiative(fighter)
		})).sort((a, b) => b.initiative - a.initiative));
		const power = [0, 1].map((side) => battle.teams[side].filter((f) => f.alive).reduce((sum, f) => sum + effectiveSpeed(f), 0) * (1 + noise()));
		const leader = power[0] >= power[1] ? 0 : 1;
		const order = [];
		for (let slot = 0; slot < RULES.teamSize; slot++) {
			const first = leader;
			const second = leader === 0 ? 1 : 0;
			if (sorted[first][slot]) order.push(sorted[first][slot].fighter);
			if (sorted[second][slot]) order.push(sorted[second][slot].fighter);
		}
		return order;
	}
	function finishByCap(battle) {
		const shareA = totalHp(battle.teams[0]) / totalMaxHp(battle.teams[0]);
		const shareB = totalHp(battle.teams[1]) / totalMaxHp(battle.teams[1]);
		battle.winner = shareA > shareB + 1e-9 ? 0 : shareB > shareA + 1e-9 ? 1 : "draw";
		battle.endedBy = "cap";
	}
	function resetRoundState(battle) {
		endOfRound(battle);
		for (const fighter of [...battle.teams[0], ...battle.teams[1]]) fighter.nextRoundSpeed = 1;
	}
	function battleOutcome(battle) {
		var _battle$winner, _battle$endedBy;
		const hpPercent = (team) => Math.round(totalHp(team) / totalMaxHp(team) * 1e4) / 100;
		return {
			winner: (_battle$winner = battle.winner) !== null && _battle$winner !== void 0 ? _battle$winner : "draw",
			rounds: battle.round,
			actions: battle.actions,
			endedBy: (_battle$endedBy = battle.endedBy) !== null && _battle$endedBy !== void 0 ? _battle$endedBy : "cap",
			deaths: battle.deaths,
			firstDeathRound: battle.firstDeathRound,
			maxHit: battle.maxHit,
			hpLeftPct: [hpPercent(battle.teams[0]), hpPercent(battle.teams[1])],
			firstDeathSide: battle.firstDeathSide,
			resourceMode: battle.resourceMode,
			resourceLeft: [sideResource(battle, 0), sideResource(battle, 1)],
			resourceWasted: [battle.resourceWasted[0], battle.resourceWasted[1]],
			fighters: [...battle.teams[0], ...battle.teams[1]].map((fighter) => ({
				uid: fighter.uid,
				side: fighter.side,
				characterId: fighter.characterId,
				cardId: fighter.cardId,
				name: fighter.name,
				role: fighter.role,
				hp: fighter.hp,
				maxHp: fighter.maxHp,
				alive: fighter.alive,
				stats: { ...fighter.stats }
			}))
		};
	}
	/** Копия боя для просчёта вариантов. Статы/эффекты копируются, карты — общие. */
	function cloneBattle(battle) {
		return {
			rng: battle.rng,
			teams: battle.teams.map((team) => team.map((fighter) => ({
				...fighter,
				effects: fighter.effects.map((effect) => ({ ...effect })),
				stats: { ...fighter.stats }
			}))),
			round: battle.round,
			actions: battle.actions,
			winner: battle.winner,
			endedBy: battle.endedBy,
			deaths: battle.deaths,
			firstDeathRound: battle.firstDeathRound,
			maxHit: battle.maxHit,
			targetRules: battle.targetRules,
			resourceWasted: [battle.resourceWasted[0], battle.resourceWasted[1]],
			resourceMode: battle.resourceMode,
			points: [battle.points[0], battle.points[1]],
			firstDeathSide: battle.firstDeathSide
		};
	}
	function applyToClone(battle, actorUid, decision) {
		const actor = [...battle.teams[0], ...battle.teams[1]].find((fighter) => fighter.uid === actorUid);
		if (!actor || !actor.alive) return;
		const target = decision.target ? [...battle.teams[0], ...battle.teams[1]].find((fighter) => {
			var _decision$target;
			return fighter.uid === ((_decision$target = decision.target) === null || _decision$target === void 0 ? void 0 : _decision$target.uid);
		}) : void 0;
		applySteps(battle, actor, decision.ability.steps, target, decision.special);
		if (battle.teams[0].every((fighter) => !fighter.alive) || battle.teams[1].every((fighter) => !fighter.alive)) checkBattleEnd(battle);
	}
	/** Оценка позиции: HP, щиты, эффекты, готовность способностей и живые карты. */
	function stateScore(battle, side) {
		var _RULES$resource$price;
		const ALIVE_BONUS = 600;
		const READY_BONUS = 45;
		const EFFECT_WEIGHT = .8;
		const evaluate = (fighter, sign) => {
			if (!fighter.alive) return 0;
			let score = (fighter.hp + fighter.shield * .9 + ALIVE_BONUS) * sign;
			if (fighter.cooldown === 0) score += READY_BONUS * sign;
			for (const effect of fighter.effects) {
				const kind = EFFECTS[effect.id].kind;
				const value = EFFECT_VALUE[effect.id] * Math.min(effect.turns, 3) * EFFECT_WEIGHT;
				score += (kind === "buff" ? value : -value) * sign;
			}
			return score;
		};
		const mine = battle.teams[side].reduce((sum, fighter) => sum + evaluate(fighter, 1), 0);
		const theirs = battle.teams[side === 0 ? 1 : 0].reduce((sum, fighter) => sum + evaluate(fighter, -1), 0);
		const price = (_RULES$resource$price = RULES.resource.pricePerPoint[battle.resourceMode]) !== null && _RULES$resource$price !== void 0 ? _RULES$resource$price : 1;
		const resource = (battle.resourceMode === "cooldown" ? 0 : sideResource(battle, side) - sideResource(battle, side === 0 ? 1 : 0)) * price;
		return mine + theirs + resource;
	}
	/**
	* Улучшенный ИИ: тот же взгляд на полезность, но с ценой ресурса.
	* Атака выгоднее, если выигрыш способности не покрывает её стоимость
	* плюс потерянную прибавку ресурса за базовую атаку.
	*/
	function resourceDecision(battle, actor) {
		var _RULES$resource$price2;
		const weights = POLICIES.resource;
		const target = chooseTarget(battle, actor, false, "balanced");
		const basicUtility = stepsUtility(battle, actor, actor.basic.steps, target, weights);
		const basic = {
			ability: actor.basic,
			special: false,
			target
		};
		if (!canUseSpecial(battle, actor)) return basic;
		const specialTarget = chooseTarget(battle, actor, true, "balanced");
		const specialUtility = stepsUtility(battle, actor, actor.special.steps, specialTarget, weights);
		if (specialUtility <= 0) return basic;
		const price = (_RULES$resource$price2 = RULES.resource.pricePerPoint[battle.resourceMode]) !== null && _RULES$resource$price2 !== void 0 ? _RULES$resource$price2 : 1;
		const cost = abilityCost(actor.special);
		const missedGain = basicGain(battle);
		const chosenSpecial = specialUtility - basicUtility > (cost + missedGain) * price;
		if (decisionRecorder) {
			var _ref;
			decisionRecorder({
				characterId: actor.characterId,
				cardId: actor.cardId,
				round: battle.round,
				hpShare: actor.hp / actor.maxHp,
				basicUtility,
				specialUtility,
				categories: categoryUtilities(battle, actor, actor.special.steps, specialTarget, weights),
				targetOptions: legalTargets(battle, actor, true).map((enemy) => ({
					uid: enemy.uid,
					name: enemy.name,
					utility: stepsUtility(battle, actor, actor.special.steps, enemy, weights)
				})),
				resource: battle.resourceMode === "cooldown" ? void 0 : battle.resourceMode === "points" ? battle.points[actor.side] : actor.energy,
				cost: battle.resourceMode === "cooldown" ? void 0 : abilityCost(actor.special),
				side: actor.side,
				targetName: (_ref = chosenSpecial ? specialTarget : target) === null || _ref === void 0 ? void 0 : _ref.name,
				targetHpShare: (() => {
					const shown = chosenSpecial ? specialTarget : target;
					return shown ? shown.hp / shown.maxHp : void 0;
				})(),
				chosenSpecial
			});
		}
		if (chosenSpecial) return {
			ability: actor.special,
			special: true,
			target: specialTarget
		};
		return basic;
	}
	function plannerDecision(battle, actor) {
		const canSpecial = canUseSpecial(battle, actor);
		const candidates = [];
		const primary = chooseTarget(battle, actor, false, "balanced");
		if (primary) candidates.push({
			ability: actor.basic,
			special: false,
			target: primary
		});
		for (const target of legalTargets(battle, actor, false)) if (target.uid !== (primary === null || primary === void 0 ? void 0 : primary.uid)) candidates.push({
			ability: actor.basic,
			special: false,
			target
		});
		if (canSpecial) for (const target of legalTargets(battle, actor, true)) candidates.push({
			ability: actor.special,
			special: true,
			target
		});
		if (candidates.length === 0) return {
			ability: actor.basic,
			special: false,
			target: void 0
		};
		let bestScore = Number.NEGATIVE_INFINITY;
		let secondScore = Number.NEGATIVE_INFINITY;
		let best = candidates[0];
		for (const candidate of candidates) {
			const sim = cloneBattle(battle);
			sim.rng = createRng(`planner:${battle.round}:${battle.actions}:${candidate.special ? "s" : "b"}`);
			for (const fighter of [...sim.teams[0], ...sim.teams[1]]) if (fighter.policy === "planner") fighter.policy = "balanced";
			applyToClone(sim, actor.uid, candidate);
			if (sim.winner === null) {
				const opponent = sim.teams[actor.side === 0 ? 1 : 0].find((fighter) => fighter.alive);
				if (opponent) applyToClone(sim, opponent.uid, chooseAction(sim, opponent));
			}
			const mySide = actor.side;
			const score = (sim.winner === null ? 0 : sim.winner === mySide ? 1e6 : sim.winner === "draw" ? 0 : -1e6) + stateScore(sim, mySide);
			if (score > bestScore) {
				secondScore = bestScore;
				bestScore = score;
				best = candidate;
			} else if (score > secondScore) secondScore = score;
		}
		if (plannerRecorder && Number.isFinite(secondScore)) plannerRecorder({
			characterId: actor.characterId,
			cardId: actor.cardId,
			candidates: candidates.length,
			bestScore,
			secondScore,
			teamHp: totalMaxHp(battle.teams[actor.side])
		});
		return best;
	}
	function createSession(teamA, teamB, seed, options = {}) {
		var _options$maxRounds3;
		return {
			battle: createBattleState(teamA, teamB, createRng(seed), options),
			queue: [],
			actor: null,
			finished: false,
			maxRounds: (_options$maxRounds3 = options.maxRounds) !== null && _options$maxRounds3 !== void 0 ? _options$maxRounds3 : RULES.maxRounds
		};
	}
	/** Возвращает следующего действующего бойца (или null, если бой закончился). */
	function sessionNextActor(session) {
		if (session.finished) return null;
		const battle = session.battle;
		for (let safety = 0; safety < 64; safety++) {
			if (battle.winner !== null) {
				session.finished = true;
				session.actor = null;
				return null;
			}
			if (session.queue.length === 0) {
				if (battle.round > 0) resetRoundState(battle);
				if (battle.round >= session.maxRounds) {
					finishByCap(battle);
					session.finished = true;
					session.actor = null;
					return null;
				}
				battle.round += 1;
				session.queue = roundOrder(battle);
				if (session.queue.length === 0) {
					finishByCap(battle);
					session.finished = true;
					return null;
				}
			}
			const actor = session.queue.shift();
			if (!actor || !actor.alive) continue;
			battle.actions += 1;
			session.actor = actor;
			return actor;
		}
		session.finished = true;
		return null;
	}
	function sessionApply(session, decision) {
		const actor = session.actor;
		if (!actor) throw new Error("Нет активного бойца");
		takeTurnWith(session.battle, actor, decision);
		session.actor = null;
		if (session.battle.winner !== null) session.finished = true;
	}
	function sessionAuto(session) {
		const actor = session.actor;
		if (!actor) throw new Error("Нет активного бойца");
		return chooseAction(session.battle, actor);
	}
	function sessionOutcome(session) {
		if (session.battle.winner === null) finishByCap(session.battle);
		return battleOutcome(session.battle);
	}
	function takeTurnWith(battle, actor, decision) {
		if (!beginTurn(battle, actor)) return;
		resolveDecision(battle, actor, decision);
	}
	Object.keys(CHARACTER_BY_ID);
	// tools/battle-prototype/src/app.ts
	/**
	* Прототип карточного боя «ЧленПипенск» — 3 на 3, режим C (общие тактические очки).
	*
	* Это только интерфейс: все правила берутся из tools/battle-sim-v3 (engine.ts, config.ts).
	* Ничего в правилах не меняется, никаких внешних запросов нет — всё считается в браузере.
	*/
	var RARITY_LABEL = {
		common: "Обычная",
		uncommon: "Необычная",
		rare: "Редкая",
		epic: "Эпическая",
		legendary: "Легендарная"
	};
	var RARITY_ORDER = [
		"common",
		"uncommon",
		"rare",
		"epic",
		"legendary"
	];
	var ROLE_CLASS = {
		striker: "role-striker",
		guardian: "role-guardian",
		seer: "role-seer"
	};
	var state = {
		phase: "setup",
		rarity: "legendary",
		picked: [],
		session: null,
		activeUid: null,
		inspectUid: null,
		pending: null,
		busy: false,
		winner: null,
		log: [],
		battleIndex: 0,
		myTeam: [],
		enemyTeam: [],
		lastRound: 0
	};
	var root = () => typeof document === "undefined" ? null : document.getElementById("app");
	/** Есть ли живая страница: в headless-прогоне интерфейс просто пропускается. */
	var hasDom = () => root() !== null;
	/** В браузере — с паузой, без страницы (смоук-прогон) — сразу. */
	var schedule = (ms, fn) => {
		if (hasDom()) window.setTimeout(fn, ms);
		else fn();
	};
	var escapeHtml = (value) => value.replace(/[&<>"]/g, (char) => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;"
	})[char]);
	function roleCount(ids, role) {
		return ids.filter((id) => {
			var _CHARACTERS$find;
			return ((_CHARACTERS$find = CHARACTERS.find((character) => character.id === id)) === null || _CHARACTERS$find === void 0 ? void 0 : _CHARACTERS$find.role) === role;
		}).length;
	}
	function togglePick(id) {
		var _CHARACTERS$find2;
		const index = state.picked.indexOf(id);
		if (index >= 0) {
			state.picked.splice(index, 1);
			renderSetup();
			return;
		}
		if (state.picked.length >= RULES.teamSize) return;
		const role = (_CHARACTERS$find2 = CHARACTERS.find((character) => character.id === id)) === null || _CHARACTERS$find2 === void 0 ? void 0 : _CHARACTERS$find2.role;
		if (!role) return;
		if (roleCount(state.picked, role) >= RULES.maxPerRole) return;
		state.picked.push(id);
		renderSetup();
	}
	function randomTeamSpecs(exclude = []) {
		const rng = createRng(`proto-${Date.now()}-${state.battleIndex}-${Math.random()}`);
		const pool = CHARACTERS.filter((character) => !exclude.includes(character.id));
		const chosen = [];
		let guard = 0;
		while (chosen.length < RULES.teamSize && guard++ < 500) {
			const character = pool[Math.floor(rng() * pool.length)];
			if (chosen.some((spec) => spec.characterId === character.id)) continue;
			if (roleCount(chosen.map((spec) => spec.characterId), character.role) >= RULES.maxPerRole) continue;
			chosen.push({
				characterId: character.id,
				cardId: `v3:${character.id}:${state.rarity}`
			});
		}
		return chosen;
	}
	function randomPick() {
		state.picked = randomTeamSpecs().map((spec) => spec.characterId);
		renderSetup();
	}
	function renderSetup() {
		var _document$getElementB, _document$getElementB2;
		const host = root();
		if (!host) return;
		const rarity = state.rarity;
		const chosenRoleLine = [
			"striker",
			"guardian",
			"seer"
		].map((role) => `${ROLES[role].name}: ${roleCount(state.picked, role)}/${RULES.maxPerRole}`).join(" · ");
		host.innerHTML = `
    <div class="setup">
      <header class="setup-head">
        <div>
          <h1>ЧленПипенск — бой 3 на 3</h1>
          <p class="sub">Прототип на правилах v3, режим C: общий запас тактических очков команды.</p>
        </div>
        <div class="rarity-box">
          <label for="rarity">Редкость карт</label>
          <select id="rarity">
            ${RARITY_ORDER.map((value) => `<option value="${value}"${value === rarity ? " selected" : ""}>${RARITY_LABEL[value]}</option>`).join("")}
          </select>
        </div>
      </header>

      <div class="rules-strip">
        <span>3 карты в команде</span>
        <span>не больше 2 карт одной роли</span>
        <span>очки: старт ${RULES.resource.pointsStart} из ${RULES.resource.pointsCap}, +${RULES.resource.pointsGain} за базовую атаку</span>
        <span>стоимость способности: ${Object.entries(RULES.resource.cost).map(([key, value]) => `${RARITY_LABEL[key]} ${value}`).join(" · ")}</span>
      </div>

      <p class="pick-line">Выбрано <b>${state.picked.length}</b> из ${RULES.teamSize} · ${chosenRoleLine}</p>

      <div class="char-grid">
        ${CHARACTERS.map((character) => {
			const card = cardOf(character.id, rarity);
			const picked = state.picked.includes(character.id);
			const blocked = !picked && (state.picked.length >= RULES.teamSize || roleCount(state.picked, character.role) >= RULES.maxPerRole);
			return `
            <button class="char ${picked ? "picked" : ""} ${blocked ? "blocked" : ""} ${ROLE_CLASS[character.role]}" data-char="${character.id}">
              <span class="char-name">${escapeHtml(character.name)}</span>
              <span class="char-meta">${ROLES[character.role].name} · ${character.hp} HP · ${character.attack} атака · ${character.speed} темп</span>
              <span class="char-ability"><b>«${escapeHtml(card.ability.name)}»</b> — ${escapeHtml(card.ability.text)}</span>
            </button>`;
		}).join("")}
      </div>

      <footer class="setup-foot">
        <button class="btn ghost" id="btn-random">Случайная команда</button>
        <button class="btn primary" id="btn-start" ${state.picked.length === RULES.teamSize ? "" : "disabled"}>
          В бой
        </button>
      </footer>
    </div>`;
		for (const button of host.querySelectorAll("[data-char]")) button.addEventListener("click", () => togglePick(button.dataset.char));
		document.getElementById("rarity").addEventListener("change", (event) => {
			state.rarity = event.target.value;
			renderSetup();
		});
		(_document$getElementB = document.getElementById("btn-random")) === null || _document$getElementB === void 0 || _document$getElementB.addEventListener("click", randomPick);
		(_document$getElementB2 = document.getElementById("btn-start")) === null || _document$getElementB2 === void 0 || _document$getElementB2.addEventListener("click", startBattle);
	}
	function startBattle() {
		if (state.picked.length !== RULES.teamSize) return;
		state.battleIndex += 1;
		state.myTeam = state.picked.map((id) => ({
			characterId: id,
			cardId: `v3:${id}:${state.rarity}`
		}));
		assertUniqueCharacters(state.myTeam);
		state.enemyTeam = randomTeamSpecs(state.picked);
		state.session = createSession(state.myTeam, state.enemyTeam, `proto-${state.battleIndex}-${Date.now()}`, {
			resourceMode: "points",
			policies: ["balanced", "balanced"]
		});
		state.phase = "battle";
		state.activeUid = null;
		state.inspectUid = null;
		state.pending = null;
		state.busy = false;
		state.winner = null;
		state.log = [];
		state.lastRound = 0;
		renderBattle();
		addLog({
			kind: "info",
			text: `Бой начался. Очков на старте: ${state.session.battle.points[0]}.`
		});
		nextTurn();
	}
	var battle = () => {
		var _state$session$battle, _state$session;
		return (_state$session$battle = (_state$session = state.session) === null || _state$session === void 0 ? void 0 : _state$session.battle) !== null && _state$session$battle !== void 0 ? _state$session$battle : null;
	};
	function findFighter(uid) {
		const current = battle();
		if (!current) return void 0;
		return [...current.teams[0], ...current.teams[1]].find((fighter) => fighter.uid === uid);
	}
	function hasStun(fighter) {
		return fighter.effects.some((effect) => effect.id === "stun");
	}
	function snapshot() {
		const current = battle();
		const units = {};
		if (!current) return {
			points: [0, 0],
			units
		};
		for (const team of current.teams) for (const fighter of team) units[fighter.uid] = {
			hp: fighter.hp,
			shield: fighter.shield,
			alive: fighter.alive,
			effects: Object.fromEntries(fighter.effects.map((effect) => [effect.id, effect.turns]))
		};
		return {
			points: [current.points[0], current.points[1]],
			units
		};
	}
	function addLog(entry) {
		state.log.push(entry);
		if (!hasDom()) return;
		const box = document.getElementById("log");
		if (!box) return;
		const line = document.createElement("div");
		line.className = `log-line log-${entry.kind}`;
		line.innerHTML = entry.text;
		box.append(line);
		box.scrollTop = box.scrollHeight;
	}
	function diffLines(before, after) {
		const lines = [];
		for (const uid of Object.keys(after.units)) {
			const old = before.units[uid];
			const now = after.units[uid];
			const fighter = findFighter(uid);
			if (!old || !now || !fighter) continue;
			if (now.hp !== old.hp) {
				const delta = now.hp - old.hp;
				pendingHp.push({
					uid,
					fromPct: Math.max(0, Math.round(old.hp / fighter.maxHp * 100))
				});
				if (delta < 0) {
					lines.push({
						kind: "damage",
						text: `${escapeHtml(fighter.name)}: <b>−${-delta}</b> HP (${old.hp} → ${now.hp})`
					});
					showFloat(fighter, `−${-delta}`, "float-dmg");
				} else {
					lines.push({
						kind: "heal",
						text: `${escapeHtml(fighter.name)}: <b>+${delta}</b> HP (${old.hp} → ${now.hp})`
					});
					showFloat(fighter, `+${delta}`, "float-heal");
				}
			}
			if (now.shield !== old.shield) {
				const delta = now.shield - old.shield;
				lines.push({
					kind: "shield",
					text: `${escapeHtml(fighter.name)}: щит ${delta > 0 ? "+" : "−"}${Math.abs(delta)} (${old.shield} → ${now.shield})`
				});
			}
			for (const [effectId, turns] of Object.entries(now.effects)) if (old.effects[effectId] === void 0) {
				var _effect$name;
				const effect = EFFECTS[effectId];
				lines.push({
					kind: "effect",
					text: `${escapeHtml(fighter.name)}: ${escapeHtml((_effect$name = effect === null || effect === void 0 ? void 0 : effect.name) !== null && _effect$name !== void 0 ? _effect$name : effectId)} на ${turns} ${turns === 1 ? "ход" : "хода"}`
				});
			}
			for (const effectId of Object.keys(old.effects)) if (now.effects[effectId] === void 0) {
				var _effect$name2;
				const effect = EFFECTS[effectId];
				lines.push({
					kind: "effect",
					text: `${escapeHtml(fighter.name)}: ${escapeHtml((_effect$name2 = effect === null || effect === void 0 ? void 0 : effect.name) !== null && _effect$name2 !== void 0 ? _effect$name2 : effectId)} спало`
				});
			}
			if (old.alive && !now.alive) lines.push({
				kind: "death",
				text: `${escapeHtml(fighter.name)} выбывает из боя`
			});
		}
		if (after.points[0] !== before.points[0]) {
			const delta = after.points[0] - before.points[0];
			lines.push({
				kind: "points",
				text: `Очки команды: ${delta > 0 ? "+" : "−"}${Math.abs(delta)} (${before.points[0]} → ${after.points[0]} из ${RULES.resource.pointsCap})`
			});
		}
		return lines;
	}
	var pendingFloats = [];
	var pendingHp = [];
	/** Показать накопленные числа и проиграть анимацию полосы HP уже после перерисовки. */
	function flushVisuals() {
		if (!hasDom()) {
			pendingFloats.length = 0;
			pendingHp.length = 0;
			return;
		}
		for (const item of pendingHp) {
			const bar = document.querySelector(`[data-uid="${item.uid}"] .hp-fill`);
			if (!bar) continue;
			const target = bar.style.width;
			bar.style.transition = "none";
			bar.style.width = `${item.fromPct}%`;
			requestAnimationFrame(() => {
				bar.style.transition = "";
				bar.style.width = target;
			});
		}
		pendingHp.length = 0;
		for (const item of pendingFloats) {
			const card = document.querySelector(`[data-uid="${item.uid}"]`);
			if (!card) continue;
			const span = document.createElement("span");
			span.className = `float ${item.className}`;
			span.textContent = item.text;
			card.append(span);
			window.setTimeout(() => span.remove(), 1100);
		}
		pendingFloats.length = 0;
	}
	function showFloat(fighter, text, className) {
		pendingFloats.push({
			uid: fighter.uid,
			text,
			className
		});
	}
	function nextTurn() {
		const session = state.session;
		if (!session) return;
		if (session.battle.winner !== null) {
			finishBattle();
			return;
		}
		const actor = sessionNextActor(session);
		if (!actor) {
			finishBattle();
			return;
		}
		const current = session.battle;
		if (current.round !== state.lastRound) {
			state.lastRound = current.round;
			addLog({
				kind: "round",
				text: `Раунд ${current.round} из ${RULES.maxRounds}`
			});
		}
		state.activeUid = actor.uid;
		if (hasStun(actor)) {
			sessionApply(session, {
				ability: actor.basic,
				special: false
			});
			addLog({
				kind: "info",
				text: `${escapeHtml(actor.name)} оглушён и пропускает ход.`
			});
			renderBattle();
			flushVisuals();
			schedule(550, nextTurn);
			return;
		}
		if (actor.side === 0) {
			state.busy = false;
			renderBattle();
			return;
		}
		state.busy = true;
		renderBattle();
		schedule(650, () => aiTurn(actor));
	}
	function aiTurn(actor) {
		const session = state.session;
		if (!session || session.battle.winner !== null) {
			finishBattle();
			return;
		}
		applyDecision(actor, sessionAuto(session));
	}
	function applyDecision(actor, decision) {
		const session = state.session;
		if (!session) return;
		const before = snapshot();
		sessionApply(session, decision);
		const after = snapshot();
		const title = decision.special ? `${escapeHtml(actor.name)} применяет «${escapeHtml(decision.ability.name)}»${decision.target ? ` → ${escapeHtml(decision.target.name)}` : ""}` : `${escapeHtml(actor.name)} бьёт базовой атакой${decision.target ? ` → ${escapeHtml(decision.target.name)}` : ""}`;
		addLog({
			kind: actor.side === 0 ? "action" : "enemy",
			text: title
		});
		for (const line of diffLines(before, after)) addLog(line);
		state.pending = null;
		renderBattle();
		flushVisuals();
		if (session.battle.winner !== null || session.finished) {
			finishBattle();
			return;
		}
		state.busy = true;
		schedule(450, nextTurn);
	}
	function finishBattle() {
		const session = state.session;
		if (!session) return;
		const outcome = sessionOutcome(session);
		state.winner = outcome.winner;
		state.phase = "over";
		state.busy = false;
		state.activeUid = null;
		renderBattle();
		addLog({
			kind: "info",
			text: `Бой окончен: ${outcome.winner === 0 ? "победа" : outcome.winner === 1 ? "поражение" : "ничья"} · раундов ${outcome.rounds} · действий ${outcome.actions}.`
		});
	}
	function abilityNeedsTarget(steps) {
		for (const raw of steps) {
			const step = raw;
			if (step.t === "chance" && step.options) {
				if (abilityNeedsTarget(step.options)) return true;
				continue;
			}
			if (step.t === "damage" && step.target !== "allEnemies") return true;
			if (step.t === "dispel") return true;
		}
		return false;
	}
	function cardHtml(fighter, mine) {
		var _RULES$resource$cost$, _RARITY_LABEL$fighter, _card$ability$text;
		const card = CARD_BY_ID[fighter.cardId];
		const cost = (_RULES$resource$cost$ = RULES.resource.cost[fighter.special.rarity]) !== null && _RULES$resource$cost$ !== void 0 ? _RULES$resource$cost$ : 0;
		const hpPercent = Math.max(0, Math.round(fighter.hp / fighter.maxHp * 100));
		const active = state.activeUid === fighter.uid && state.phase === "battle";
		const targetable = state.pending !== null && fighter.side === 1 && fighter.alive && isLegalTarget(fighter);
		return `
    <article class="${[
			"card",
			ROLE_CLASS[fighter.role],
			`rarity-${fighter.special.rarity}`,
			mine ? "mine" : "enemy",
			active ? "active" : "",
			!fighter.alive ? "dead" : "",
			targetable ? "targetable" : "",
			state.inspectUid === fighter.uid ? "inspected" : ""
		].join(" ")}" data-uid="${fighter.uid}">
      <div class="card-top">
        <span class="card-name">${escapeHtml(fighter.name)}</span>
        <span class="card-role">${ROLES[fighter.role].name}</span>
      </div>
      <div class="card-rarity">${(_RARITY_LABEL$fighter = RARITY_LABEL[fighter.special.rarity]) !== null && _RARITY_LABEL$fighter !== void 0 ? _RARITY_LABEL$fighter : ""}</div>
      <div class="hp-bar">
        <div class="hp-fill" style="width:${hpPercent}%"></div>
        <span class="hp-text">${fighter.hp} / ${fighter.maxHp}</span>
      </div>
      <div class="card-row">
        <span class="stat" title="Атака">⚔ ${Math.round(fighter.attack)}</span>
        <span class="stat" title="Защита">🛡 ${Math.round(fighter.defense)}</span>
        <span class="stat" title="Темп">⚡ ${Math.round(fighter.speed)}</span>
        ${fighter.shield > 0 ? `<span class="shield-chip">щит ${fighter.shield}</span>` : ""}
      </div>
      <div class="effects">
        ${fighter.effects.map((effect) => `<span class="effect ${EFFECTS[effect.id].kind === "buff" ? "buff" : "debuff"}" title="${escapeHtml(EFFECTS[effect.id].description)}">${escapeHtml(EFFECTS[effect.id].name)} · ${effect.turns}</span>`).join("")}
      </div>
      <div class="card-ability">
        <span class="ability-cost">${cost}</span>
        <span class="ability-name">«${escapeHtml(fighter.special.name)}»</span>
      </div>
      <div class="card-detail">${escapeHtml((_card$ability$text = card === null || card === void 0 ? void 0 : card.ability.text) !== null && _card$ability$text !== void 0 ? _card$ability$text : "")}</div>
    </article>`;
	}
	function isLegalTarget(target) {
		const session = state.session;
		const actor = state.activeUid ? findFighter(state.activeUid) : void 0;
		if (!session || !actor || !state.pending) return false;
		return legalTargets(session.battle, actor, state.pending.special).some((unit) => unit.uid === target.uid);
	}
	function renderBattle() {
		const host = root();
		const session = state.session;
		if (!session || !host) return;
		const current = session.battle;
		const actor = state.activeUid ? findFighter(state.activeUid) : void 0;
		const points = current.points[0];
		const enemyPoints = current.points[1];
		const inspector = state.inspectUid ? findFighter(state.inspectUid) : void 0;
		const actionsHtml = (() => {
			var _RULES$resource$cost$2;
			if (state.phase === "over") return `
        <div class="result ${state.winner === 0 ? "win" : state.winner === 1 ? "lose" : "draw"}">
          <h2>${state.winner === 0 ? "Победа" : state.winner === 1 ? "Поражение" : "Ничья"}</h2>
          <p>Раундов: ${current.round} · действий: ${current.actions}</p>
          <p>Урон: ваш ${Math.round(current.teams[0].reduce((sum, fighter) => sum + fighter.stats.damageDealt, 0))} · противника ${Math.round(current.teams[1].reduce((sum, fighter) => sum + fighter.stats.damageDealt, 0))}</p>
          <button class="btn primary" id="btn-again">Ещё бой</button>
          <button class="btn ghost" id="btn-team">Сменить команду</button>
        </div>`;
			if (!actor || actor.side !== 0) return `<p class="wait">Ход противника…</p>`;
			const cost = (_RULES$resource$cost$2 = RULES.resource.cost[actor.special.rarity]) !== null && _RULES$resource$cost$2 !== void 0 ? _RULES$resource$cost$2 : 0;
			const affordable = canUseSpecial(current, actor);
			if (state.pending) return `
        <p class="hint">Выберите цель: <b>${escapeHtml(actor.name)}</b> · ${state.pending.special ? "способность" : "базовая атака"}</p>
        <button class="btn ghost" id="btn-cancel">Отмена</button>`;
			return `
      <p class="hint">Ход: <b>${escapeHtml(actor.name)}</b></p>
      <button class="btn" data-action="basic">Базовая атака <span class="btn-note">+${RULES.resource.pointsGain} очков</span></button>
      <button class="btn ${affordable ? "" : "disabled"}" data-action="special" ${affordable ? "" : "disabled"}>
        Способность «${escapeHtml(actor.special.name)}» <span class="btn-note">${cost} очков</span>
      </button>
      ${affordable ? "" : `<p class="hint small">Не хватает очков: нужно ${cost}, есть ${points}.</p>`}`;
		})();
		host.innerHTML = `
    <div class="battle">
      <div class="board">
        <div class="side-head">
          <span>Противник</span>
          <span class="enemy-pool">очки противника: ${enemyPoints}</span>
        </div>
        <div class="row">${current.teams[1].map((fighter) => cardHtml(fighter, false)).join("")}</div>

        <div class="center-strip">
          <div class="pool">
            <span class="pool-label">Тактические очки команды</span>
            <div class="pool-bar"><div class="pool-fill" style="width:${points / RULES.resource.pointsCap * 100}%"></div></div>
            <span class="pool-value">${points} / ${RULES.resource.pointsCap}</span>
          </div>
          <div class="round">Раунд ${current.round} / ${RULES.maxRounds}</div>
        </div>

        <div class="side-head"><span>Ваша команда</span><span class="muted">+${RULES.resource.pointsGain} очков за каждую базовую атаку</span></div>
        <div class="row">${current.teams[0].map((fighter) => cardHtml(fighter, true)).join("")}</div>
      </div>

      <aside class="panel">
        <div class="panel-block">
          <h3>Действие</h3>
          ${actionsHtml}
        </div>
        <div class="panel-block info">
          <h3>${inspector ? escapeHtml(inspector.name) : "Подсказка"}</h3>
          ${inspector ? `<p class="muted">${ROLES[inspector.role].name} · пассив: ${escapeHtml(ROLES[inspector.role].passive)} — ${escapeHtml(ROLES[inspector.role].passiveText)}</p>
                 <p class="muted"><b>Базовая:</b> ${escapeHtml(inspector.basic.name)}</p>
                 <p class="muted"><b>Способность «${escapeHtml(inspector.special.name)}»</b> (${RULES.resource.cost[inspector.special.rarity]}): ${escapeHtml(inspector.special.text)}</p>` : `<p class="muted">Нажмите на карточку, чтобы увидеть её способность и пассив роли. Когда подходит ваш ход, выберите действие и цель.</p>`}
        </div>
        <div class="panel-block log-block">
          <h3>Ход боя</h3>
          <div class="log" id="log">
            ${state.log.map((entry) => `<div class="log-line log-${entry.kind}">${entry.text}</div>`).join("")}
          </div>
        </div>
      </aside>
    </div>`;
		const logBox = host.querySelector(".log");
		if (logBox) logBox.scrollTop = logBox.scrollHeight;
		wireBattleEvents();
	}
	function wireBattleEvents() {
		var _document$getElementB3, _document$getElementB4, _document$getElementB5;
		const host = root();
		if (!host) return;
		for (const card of host.querySelectorAll(".card")) card.addEventListener("click", () => {
			const uid = card.dataset.uid;
			const fighter = findFighter(uid);
			if (!fighter) return;
			if (state.pending && fighter.side === 1 && isLegalTarget(fighter)) {
				commitPlayerAction(fighter);
				return;
			}
			state.inspectUid = state.inspectUid === uid ? null : uid;
			renderBattle();
		});
		host.querySelectorAll("[data-action]").forEach((button) => {
			button.addEventListener("click", () => {
				const special = button.dataset.action === "special";
				const actor = state.activeUid ? findFighter(state.activeUid) : void 0;
				if (!actor || state.busy) return;
				if (special && !canUseSpecial(state.session.battle, actor)) return;
				if (abilityNeedsTarget(special ? actor.special.steps : actor.basic.steps)) {
					state.pending = { special };
					renderBattle();
					return;
				}
				actForPlayer(special, void 0);
			});
		});
		(_document$getElementB3 = document.getElementById("btn-cancel")) === null || _document$getElementB3 === void 0 || _document$getElementB3.addEventListener("click", () => {
			state.pending = null;
			renderBattle();
		});
		(_document$getElementB4 = document.getElementById("btn-again")) === null || _document$getElementB4 === void 0 || _document$getElementB4.addEventListener("click", () => {
			state.picked = state.myTeam.map((spec) => spec.characterId);
			startBattle();
		});
		(_document$getElementB5 = document.getElementById("btn-team")) === null || _document$getElementB5 === void 0 || _document$getElementB5.addEventListener("click", () => {
			state.phase = "setup";
			state.session = null;
			state.log = [];
			renderSetup();
		});
	}
	function commitPlayerAction(target) {
		var _state$pending;
		actForPlayer(Boolean((_state$pending = state.pending) === null || _state$pending === void 0 ? void 0 : _state$pending.special), target === null || target === void 0 ? void 0 : target.uid);
	}
	/** Начать бой заданным составом (сторона игрока — первая). */
	function startBattleWith(specs) {
		var _specs$0$cardId$split, _specs$;
		state.myTeam = specs;
		state.picked = specs.map((spec) => spec.characterId);
		state.rarity = (_specs$0$cardId$split = (_specs$ = specs[0]) === null || _specs$ === void 0 ? void 0 : _specs$.cardId.split(":").pop()) !== null && _specs$0$cardId$split !== void 0 ? _specs$0$cardId$split : state.rarity;
		startBattle();
	}
	/** Может ли игрок сейчас действовать и какие варианты доступны. */
	function playerTurn() {
		var _RULES$resource$cost$3;
		const session = state.session;
		const actor = state.activeUid ? findFighter(state.activeUid) : void 0;
		if (!session || !actor || actor.side !== 0 || state.phase !== "battle" || state.busy) return null;
		return {
			name: actor.name,
			special: true,
			cost: (_RULES$resource$cost$3 = RULES.resource.cost[actor.special.rarity]) !== null && _RULES$resource$cost$3 !== void 0 ? _RULES$resource$cost$3 : 0,
			canSpecial: canUseSpecial(session.battle, actor)
		};
	}
	/** Ход игрока: базовая атака или способность, при необходимости — с целью. */
	function actForPlayer(special, targetUid) {
		const session = state.session;
		const actor = state.activeUid ? findFighter(state.activeUid) : void 0;
		if (!session || !actor || actor.side !== 0 || state.phase !== "battle" || state.busy) return false;
		if (special && !canUseSpecial(session.battle, actor)) return false;
		const target = targetUid ? findFighter(targetUid) : void 0;
		if (abilityNeedsTarget(special ? actor.special.steps : actor.basic.steps)) {
			if (!target) return false;
			if (!legalTargets(session.battle, actor, special).some((unit) => unit.uid === target.uid)) return false;
		}
		state.busy = true;
		state.pending = null;
		applyDecision(actor, {
			ability: special ? actor.special : actor.basic,
			special,
			target
		});
		return true;
	}
	var prototypeState = state;
	/** Отладочный доступ из консоли браузера: window.battlePrototype.state */
	if (typeof window !== "undefined") window.battlePrototype = { state };
	function boot() {
		state.picked = randomTeamSpecs().map((spec) => spec.characterId);
		renderSetup();
	}
	if (hasDom()) boot();
	exports.actForPlayer = actForPlayer;
	exports.playerTurn = playerTurn;
	exports.prototypeState = prototypeState;
	exports.startBattleWith = startBattleWith;
	return exports;
})({});

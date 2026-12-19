const fs = require("fs")
const os = require("os")
const path = require("path")
const { execFileSync } = require("child_process")
const { app } = require("electron")
const { presentImage, fileInside, jobsRoot, frameUrl, resolveJob } = require("./files")
const { allowSource } = require("./protocol")
const { generateStill, castTier, castPixels } = require("./ark-images")
const { createBlankJob, saveScript } = require("./script-store")
const { renameJob } = require("./job-store")
const { generateFilm, refreshFilmTasks } = require("./ark-video")
const { readTasks, updateFilmTask } = require("./film-tasks")
const { speechLines } = require("./burn-subs")
const { readSettings } = require("./settings-store")
const { arkModel } = require("./ark-models")
const { trackRemote } = require("./remote-log")
const { textCharge } = require("./bill")

const PROMPT_URL = "https://ark.cn-beijing.volces.com/api/v3/chat/completions"
const QUALITY_TIERS = ["1K", "1.5K", "2K"]

function posterQuality(value) {
  return castTier(value)
}

function posterUnits(value) {
  const n = Math.round(Number(value) || 0)
  if (n < 1) return 1
  return Math.min(n, 12)
}

const PLANT_LETTER = "画面上一定要有花体字。不要密密麻麻，不要水印和乱码。"
const PLANT_TITLE = "用花体字当主标题，字要少、要好看。"
const PLANT_SELL = "根据上面的产品特征，用花体字自由排布一两句卖点、材质、用法或场景文案，版式可以活泼一点。"
const PLANT_COVER = "用有设计感的花体字做标题，描述这件商品。字要少、要好看，像海报标题。"

const POSTER_TRADES = [
  {
    id: "plant",
    label: "绿植花卉",
    noun: "盆",
    styles: [
      {
        id: "lush",
        label: "枝繁叶茂",
        line: "叶子更密更蓬松，长势饱满，盆面干净，光线提亮。",
        lettering: PLANT_LETTER,
        titleLine: PLANT_TITLE,
        sellLine: PLANT_SELL,
        coverLine: PLANT_COVER,
        polishPhoto: "",
        polishBare: "",
        person: "",
        placeNote: "",
        speech: "",
        film: "",
      },
      {
        id: "fresh",
        label: "清新窗边",
        line: "窗边自然光，叶子健康舒展，不刻意堆密，盆面干净。",
        lettering: PLANT_LETTER,
        titleLine: PLANT_TITLE,
        sellLine: PLANT_SELL,
        coverLine: PLANT_COVER,
        polishPhoto: "以这张参考图为本：品种、叶形和颜色必须还能认出是同一盆，不要换成别的植物。不要为了显得茂盛去改品种，也不要额外堆很多新叶子。整体提亮，光线像窗边的自然光，通透、干净。去掉黄叶、灰尘、水渍和盆面脏渍，叶子舒展、健康，疏密接近原片。场景偏清爽的窗台、浅色桌面或浅色墙，不要车间，不要重色影棚。",
        polishBare: "画面干净、提亮。按产品名称画一盆健康的绿植，叶子舒展清楚，不要发黄，盆面干净。用窗边自然光，不要画成工业品，也不要把叶子刻意堆得很密。",
        person: "这张必须带上相关人物。人物在窗边或桌旁看这盆植物，或轻轻整理叶片，神情自然。不要挡住植株，不要浇得满手泥，也不要抢戏。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余场景用窗边、浅色桌面或干净墙面的自然光。叶子健康舒展即可，不要刻意堆密，也不要画成车间。",
        speech: "这是绿植。用轻松的口气讲它摆在窗边或桌上的感觉，叶子点到即可。不要把它说成机器或日用品，也不要说成特别茂密的另一株。",
        film: "人拿着这盆绿植对着镜头介绍。背景是窗边或浅色桌面的自然光。叶子健康、清楚，不要修成特别茂密的另一株，也不要换成别的植物。",
      },
      {
        id: "wood",
        label: "森系原木",
        line: "原木桌面，一点苔藓或枯枝，光线柔，叶子健康但不刻意堆密。",
        lettering: PLANT_LETTER,
        titleLine: PLANT_TITLE,
        sellLine: PLANT_SELL,
        coverLine: PLANT_COVER,
        polishPhoto: "以这张参考图为本：品种、叶形和颜色必须还能认出是同一盆，不要换成别的植物。不要为了显得茂盛去改品种，也不要额外堆很多新叶子。放在原木桌面、木托或浅色木架上，可以有一点苔藓、枯枝或小石子做陪衬，但不要抢植物。光线柔和，像室内的自然光，去掉黄叶、灰尘和盆面脏渍。不要车间，不要冷白影棚。",
        polishBare: "按产品名称画一盆健康的绿植，放在原木桌面上，可以有一点苔藓或枯枝。叶子舒展清楚，不要发黄，不要刻意堆得很密。不要画成工业品。",
        person: "这张必须带上相关人物。人物在原木桌旁看这盆植物，或轻轻整理叶片，神情自然。不要挡住植株，也不要抢戏。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余用原木桌面、木托或浅色木架，光线柔和。叶子健康即可，不要刻意堆密，也不要画成车间。",
        speech: "这是绿植。用轻松的口气讲它摆在木桌上的感觉。不要把它说成机器或日用品，也不要说成特别茂密的另一株。",
        film: "人拿着这盆绿植对着镜头介绍。背景是原木桌面，光线柔和。叶子健康、清楚，不要修成特别茂密的另一株。",
      },
      {
        id: "white",
        label: "极简白棚",
        line: "纯白或浅灰棚拍，植株完整，阴影很轻，不改品种。",
        lettering: PLANT_LETTER,
        titleLine: PLANT_TITLE,
        sellLine: PLANT_SELL,
        coverLine: PLANT_COVER,
        polishPhoto: "以这张参考图为本：品种、叶形和颜色必须还能认出是同一盆，不要换成别的植物，也不要为了茂盛去加很多叶子。纯白或很浅的灰背景，植株完整、居中，阴影很轻。去掉黄叶、灰尘、水渍和盆面脏渍。不要家居杂物，不要车间，不要重色背景。",
        polishBare: "按产品名称画一盆绿植的白底棚拍。植株完整居中，阴影很轻，叶子健康清楚。不要堆场景，不要画成工业品。",
        person: "这张不要为了摆拍加人。如果必须有参照，只用一双手在旁边比大小，不要挡住植株。",
        placeNote: "这套是极简白棚。尽量保持纯白或很浅的背景，不要家居杂物，不要车间。叶子按原片来，不要刻意堆密。",
        speech: "这是绿植白底款。直接讲这盆植物本身。不要编成另一个品种，也不要说成机器。",
        film: "浅白背景里介绍这盆绿植。植株完整，阴影很轻，不要换成别的植物，不要家居杂物抢戏。",
      },
      {
        id: "yard",
        label: "庭院日光",
        line: "庭院或阳台的白天光，砖石或木地板，植株仍是主角。",
        lettering: PLANT_LETTER,
        titleLine: PLANT_TITLE,
        sellLine: PLANT_SELL,
        coverLine: PLANT_COVER,
        polishPhoto: "以这张参考图为本：品种、叶形和颜色必须还能认出是同一盆，不要换成别的植物，也不要额外堆很多新叶子。放在庭院、阳台或台阶上，砖石、木地板或浅色地砖，白天的自然光，背景可以有一点绿但要虚、不要抢这盆。去掉黄叶和脏渍。不要车间，不要纯黑背景。",
        polishBare: "按产品名称画一盆绿植，放在白天的庭院或阳台上。植株清楚，光线是日光。不要画成工业品，也不要把叶子堆得不像原品种。",
        person: "这张必须带上相关人物。人物在庭院或阳台上看这盆植物，或蹲下来照料，神情自然。不要挡住植株，也不要抢戏。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余用庭院、阳台或台阶的白天光。不要车间，叶子不要刻意堆密。",
        speech: "这是绿植。讲它放在阳台或院子里的感觉。不要说成机器，也不要说成特别茂密的另一株。",
        film: "人在阳台或庭院里拿着这盆绿植介绍。白天的自然光，植株清楚，不要换成别的植物。",
      },
      {
        id: "lamp",
        label: "暖灯夜色",
        line: "室内暖灯，背景略暗，叶子清楚，像晚上摆在家里。",
        lettering: PLANT_LETTER,
        titleLine: PLANT_TITLE,
        sellLine: PLANT_SELL,
        coverLine: PLANT_COVER,
        polishPhoto: "以这张参考图为本：品种、叶形和颜色必须还能认出是同一盆，不要换成别的植物，也不要额外堆很多新叶子。放在晚上的室内，暖色台灯或壁灯，背景略暗但植株和盆要清楚。去掉黄叶和脏渍。不要日光车间，不要冷白影棚，不要把夜晚画成中午。",
        polishBare: "按产品名称画一盆绿植，放在晚上的室内暖灯下。叶子清楚，背景略暗。不要画成工业品，也不要刻意堆密。",
        person: "这张必须带上相关人物。人物在暖灯旁看这盆植物，神情放松。不要挡住植株，也不要抢戏。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余用室内暖灯、背景略暗。不要画成白天的院子，也不要画成车间。",
        speech: "这是绿植。讲它晚上摆在家里、暖灯旁边的感觉。不要说成机器，也不要说成特别茂密的另一株。",
        film: "人在室内暖灯前拿着这盆绿植介绍。背景略暗，植株清楚，不要换成别的植物。",
      },
    ],
  },
  {
    id: "industry",
    label: "工业品",
    noun: "件",
    styles: [
      {
        id: "precision",
        label: "精密棚拍",
        line: "浅灰棚拍，结构清楚，金属和涂层质感真实，边缘利落。",
        lettering: "画面上用少而清楚的标题字，字形硬朗。不要花体得像花卉海报，不要水印和乱码。",
        titleLine: "用硬朗的标题字当主标题，字要少、要清楚。",
        sellLine: "不要写产品名称。用硬朗的标题字写一两句能确定的结构、材质或用法，不确定的型号不要写上。",
        coverLine: "用硬朗的标题字做标题，字少、清楚，像工业目录而不是花卉海报。",
        polishPhoto: "以这张参考图为本：结构、接口、材质和颜色必须还能认出是同一件，不要换成别的型号。浅灰或浅色棚拍，产品居中、完整。金属、塑料和涂层的质感要真实，高光干净，边缘清楚。去掉油污、指纹、灰尘和无关杂物；产品本身的喷砂、拉丝或刻字如果原片就有，就保留。不要画叶子、花盆、花草和家居软装。",
        polishBare: "按产品名称画这件工业品。浅灰棚拍，结构完整，边缘清楚，材质真实。不要画成绿植、食物或日用品。",
        person: "这张必须带上相关人物，只用一双戴薄手套的手在展示或操作，好让人看清用法。不要挡住主体，不要摆成生活摆拍，也不要抢戏。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余按工业棚拍来：浅灰背景或干净工作台，突出结构和接口。不要画叶子、花盆、浇水和家里的软装。",
        speech: "这是工业品。讲结构、材质和怎么用，口气干脆。不要说成绿植，不要说「这盆」，不要编型号和认证。",
        film: "人在浅色棚拍或干净工作台前介绍这件工业品。结构清楚，不要换成别的型号，不要出现花草和家居软装。",
      },
      {
        id: "workshop",
        label: "车间实拍",
        line: "干净的车间或工作台，顶灯清楚，产品仍是主角。",
        lettering: "画面上用少而清楚的标题字，字形硬朗。不要花体得像花卉海报，不要水印和乱码。",
        titleLine: "用硬朗的标题字当主标题，字要少、要清楚。",
        sellLine: "不要写产品名称。用硬朗的标题字写一两句能确定的用途或安装方式，不确定的参数不要写上。",
        coverLine: "用硬朗的标题字做标题，字少、清楚。",
        polishPhoto: "以这张参考图为本：结构和颜色不要换。环境可以是干净的车间、工作台或设备旁，真实但不要脏乱，不要油污满地。光线用车间顶灯加一点补光，清楚，不要影楼柔光。产品仍是画面中心。不要画客厅、花草和花盆。",
        polishBare: "按产品名称画这件工业品。可以放在干净的工作台或车间一角，光线清楚，环境真实但不脏。不要画成绿植。",
        person: "这张必须带上相关人物。可以是工人或一双戴手套的手在旁边对位、操作或展示。不要挡住主体，不要抢戏。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余场景用干净的车间、工作台或设备旁。不要画客厅、窗边绿植、浇水和花盆。",
        speech: "这是在车间或工位上用的工业品。讲它装在哪、怎么用，口气像现场介绍。不要说成盆栽，不要编参数。",
        film: "人在干净的车间或工作台前拿着这件工业品介绍。环境真实但不脏，产品始终清楚，不要出现花草。",
      },
      {
        id: "catalog",
        label: "白底目录",
        line: "纯白背景，产品完整，阴影很轻，像目录页。",
        lettering: "画面上用少而清楚的标题字。不要花体，不要水印和乱码。",
        titleLine: "用清楚的标题字当主标题，字要少。",
        sellLine: "不要写产品名称。用清楚的标题字写一两句能确定的特点，不确定的参数不要写死。",
        coverLine: "用清楚的标题字做标题，字少，像产品目录。",
        polishPhoto: "以这张参考图为本：结构、接口和颜色不要换。纯白背景，正面或略带角度，产品完整、居中，阴影很轻。不要场景，不要人物，不要花草。去掉灰尘和油污。",
        polishBare: "按产品名称画白底目录图。产品完整居中，阴影很轻。不要场景，不要人物，不要画成绿植。",
        person: "这张即使需要参照，也只允许一双不起眼的手做大小对比，优先不加人。不要挡住产品。",
        placeNote: "这套是白底目录。尽量保持纯白或很浅的背景，不要家居场景，不要绿植，不要花盆。",
        speech: "这是工业目录款。直接讲能看清的结构和用途。不要编参数，不要说成盆栽。",
        film: "浅色或白底背景里介绍这件工业品。产品完整，不要生活场景，不要花草。",
      },
    ],
  },
  {
    id: "home",
    label: "家居日用",
    noun: "件",
    styles: [
      {
        id: "living",
        label: "居家场景",
        line: "自然光，桌面或柜面，产品在被使用，色调温暖。",
        lettering: "画面上用少而清楚的标题字，可以有一点生活气。不要密密麻麻，不要水印和乱码。",
        titleLine: "用清楚的标题字当主标题，字要少、要好看。",
        sellLine: "不要写产品名称。用清楚的标题字写一两句用法或摆放，不确定的尺寸不要编。",
        coverLine: "用有一点生活气的标题字做标题，字少、清楚。",
        polishPhoto: "以这张参考图为本：款式和颜色不要换。放进真实的居家环境，自然光，桌面、柜面或地面，色调温，背景略虚。产品在被使用，但仍是画面中心。去掉灰尘和杂乱。不要画成车间，也不要把日用品画成一盆植物。",
        polishBare: "按产品名称画这件家居用品。放在自然光的桌面或柜面上，干净、色调温，产品完整。不要画成绿植或工业零件。",
        person: "这张必须带上相关人物。人物在家里自然地使用它，表情放松。不要挡住产品，也不要抢戏。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余用家里的桌面、柜面或地面，自然光。不要画车间，也不要把它画成一盆植物。",
        speech: "这是家居日用。讲它放在哪、怎么用，口气像在家里聊天。不要说成绿植或机器，不要编尺寸。",
        film: "人在家里的桌面或柜前拿着这件用品介绍。自然光，产品清楚，不要换成别的商品。",
      },
      {
        id: "plain",
        label: "白底干净",
        line: "白底，阴影轻，产品完整，适合做主图。",
        lettering: "画面上用少而清楚的标题字。不要密密麻麻，不要水印和乱码。",
        titleLine: "用清楚的标题字当主标题，字要少。",
        sellLine: "不要写产品名称。用清楚的标题字写一两句用法，不确定的内容不要写上。",
        coverLine: "用清楚的标题字做标题，字少。",
        polishPhoto: "以这张参考图为本：款式和颜色不要换。纯白背景，产品完整居中，阴影很轻，边缘清楚。去掉污渍。不要场景和人物抢戏，不要画成绿植。",
        polishBare: "按产品名称画白底商品图。产品完整，阴影很轻。不要画成绿植或工业零件。",
        person: "这张不要为了摆拍加人。如果必须有参照，只用一双手，不要挡主体。",
        placeNote: "优先白底或很浅的背景。不要车间，不要绿植，不要花盆。",
        speech: "这是家居白底款。直接讲用途。不要编场景故事，不要说成盆栽。",
        film: "干净的浅色背景里介绍这件用品。产品完整，不要花草。",
      },
    ],
  },
  {
    id: "beauty",
    label: "美妆个护",
    noun: "件",
    styles: [
      {
        id: "studio",
        label: "质感棚拍",
        line: "柔和渐变，瓶身高光干净，不写疗效。",
        lettering: "画面上用精致、少而清楚的标题字。不要密密麻麻，不要水印和乱码，不要写成药品说明。",
        titleLine: "用精致的标题字当主标题，字要少。不要写成药品名。",
        sellLine: "不要写产品名称。用精致的标题字写一两句质地或用法，不要写疗效和认证。",
        coverLine: "用精致的标题字做标题，字少。不要写成药品海报。",
        polishPhoto: "以这张参考图为本：瓶型、膏体或质地、颜色不要换。柔和的浅色或低饱和渐变背景，高光干净，质感清楚。水珠或膏体只在参考图里有的时候才画。不要写成药品，不要画绿植和车间。",
        polishBare: "按产品名称画这件美妆或个护产品。柔和棚拍，包装完整，高光干净。不要编疗效，不要画成药品或绿植。",
        person: "这张必须带上相关人物。可以有手拿着产品靠近镜头，皮肤自然。不要挡住包装上的字，不要画成医疗场景。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余用柔和棚拍。不要写成药品，不要画绿植和车间。",
        speech: "这是美妆或个护。讲质地和怎么用。不要编疗效、认证和医疗效果。",
        film: "柔和棚拍里，人拿着这件美妆产品介绍。包装清楚，不要医疗背景，不要花草抢戏。",
      },
      {
        id: "vanity",
        label: "梳妆台",
        line: "大理石或木梳妆台，镜子虚化，产品是主体。",
        lettering: "画面上用精致、少而清楚的标题字。不要密密麻麻，不要水印和乱码，不要写成药品说明。",
        titleLine: "用精致的标题字当主标题，字要少。",
        sellLine: "不要写产品名称。用精致的标题字写一两句使用场景，不要写疗效。",
        coverLine: "用精致的标题字做标题，字少。",
        polishPhoto: "以这张参考图为本：包装不要换。放在大理石或浅木梳妆台上，镜子和杂物可以虚化在后面。自然光或柔光，产品是主体。不要脏乱，不要医疗器械，不要绿植抢戏。",
        polishBare: "按产品名称画这件美妆产品，放在干净的梳妆台上，产品清楚。不要编疗效。",
        person: "这张必须带上相关人物。人物在梳妆台前使用它，镜子可以入画。不要挡住产品，不要抢戏。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余用梳妆台、镜前或干净台面。不要画车间和绿植，不要写成药品。",
        speech: "这是放在梳妆台上的美妆或个护。讲使用时的感觉。不要编疗效和认证。",
        film: "人在梳妆台前拿着产品介绍。背景干净，产品清楚，不要医疗场景。",
      },
    ],
  },
  {
    id: "food",
    label: "食品饮品",
    noun: "件",
    styles: [
      {
        id: "appetite",
        label: "食欲特写",
        line: "食物质地清楚，热食可有一点蒸汽，不要塑料假感。",
        lettering: "画面上用少而清楚的标题字，可以有一点食欲感。不要密密麻麻，不要水印和乱码，不要写营养承诺。",
        titleLine: "用清楚的标题字当主标题，字要少。不要写营养功效。",
        sellLine: "不要写产品名称。用清楚的标题字写一两句口味或吃法，不要写营养承诺。",
        coverLine: "用清楚的标题字做标题，字少。不要写功效。",
        polishPhoto: "以这张参考图为本：食物或包装的样子不要换。突出质地，热食可以有一点蒸汽，冷食要新鲜，酱汁和切面要真实。光线暖一点，背景干净。不要塑料假感，不要画绿植和车间，不要编营养承诺。",
        polishBare: "按产品名称画这件食品或饮品。质地真实，光线暖，背景干净。不要编营养功效，不要画成绿植。",
        person: "这张必须带上相关人物。可以有手在夹、倒或端，让人看清怎么吃。不要挡住食物主体。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余突出食物或包装本身。不要画成绿植或工业零件，不要编营养承诺。",
        speech: "这是食品或饮品。讲口味和怎么吃。不要编营养疗效和认证。",
        film: "人在干净的餐台前介绍这件食品。质地清楚，不要夸张特效，不要花草抢戏。",
      },
      {
        id: "table",
        label: "餐桌场景",
        line: "简洁餐具，食物在餐桌中央，像日常吃饭。",
        lettering: "画面上用少而清楚的标题字。不要密密麻麻，不要水印和乱码，不要写营养承诺。",
        titleLine: "用清楚的标题字当主标题，字要少。",
        sellLine: "不要写产品名称。用清楚的标题字写一两句适合什么时候吃，不要写功效。",
        coverLine: "用清楚的标题字做标题，字少。",
        polishPhoto: "以这张参考图为本。放在简洁的餐桌上，餐具少而干净，食物或包装在画面中央。自然光，像日常吃饭，不要宴席堆满，不要绿植抢戏。",
        polishBare: "按产品名称画这件食品，放在简洁餐桌上，食物清楚。不要编营养功效。",
        person: "这张必须带上相关人物。人物坐在桌边准备吃或正在倒，表情自然。不要挡食物。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余用餐桌。不要车间，不要把它画成盆栽。",
        speech: "这是餐桌上的食品或饮品。讲它适合什么时候吃。不要编功效。",
        film: "人在餐桌前介绍这件食品。餐具简单，产品清楚。",
      },
    ],
  },
  {
    id: "digital",
    label: "数码家电",
    noun: "件",
    styles: [
      {
        id: "glow",
        label: "科技光感",
        line: "冷色或深色背景，轮廓光，屏幕和接口清楚，不要乱码。",
        lettering: "画面上用少而清楚的标题字，字形利落。不要密密麻麻，不要水印和乱码。屏幕上也不要乱码。",
        titleLine: "用利落的标题字当主标题，字要少。",
        sellLine: "不要写产品名称。用利落的标题字写一两句用途，不确定的参数不要编。",
        coverLine: "用利落的标题字做标题，字少、清楚。",
        polishPhoto: "以这张参考图为本：机身、接口和颜色不要换。冷色或深色背景，轮廓光干净，反射真实。屏幕上如果要有内容，用简单图形，不要乱码和假界面。不要画绿植和油污车间。",
        polishBare: "按产品名称画这件数码或家电。轮廓清楚，冷色光。屏幕不要乱码，不要画成绿植。",
        person: "这张必须带上相关人物。可以有手在点按或拿起，看清怎么用。不要挡屏幕和接口。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余用干净的科技光。屏幕不要乱码。不要画绿植和花盆。",
        speech: "这是数码或家电。讲它用来做什么。不要编参数和认证，不要说成盆栽。",
        film: "人在干净的深色或冷色背景前介绍这件产品。机身完整，屏幕不要乱码，不要花草。",
      },
      {
        id: "desk",
        label: "桌面使用",
        line: "整洁书桌，手在使用，产品完整。",
        lettering: "画面上用少而清楚的标题字。不要密密麻麻，不要水印和乱码。屏幕上也不要乱码。",
        titleLine: "用清楚的标题字当主标题，字要少。",
        sellLine: "不要写产品名称。用清楚的标题字写一两句日常用法，不要编参数。",
        coverLine: "用清楚的标题字做标题，字少。",
        polishPhoto: "以这张参考图为本。放在整洁的书桌上，键盘、杯子可以做陪衬但不要抢戏。自然光或台灯。产品完整，能认出是同一件。屏幕不要乱码。不要画绿植和车间油污。",
        polishBare: "按产品名称画这件数码产品，放在整洁书桌上，产品完整。屏幕不要乱码。",
        person: "这张必须带上相关人物。人物坐在书桌前使用它，上半身即可。不要挡产品。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余用整洁书桌。不要车间油污，不要绿植，屏幕不要乱码。",
        speech: "这是桌上用的数码或家电。讲日常怎么用。不要编参数。",
        film: "人在书桌前拿着或使用这件产品介绍。桌面整洁，产品清楚，屏幕不要乱码。",
      },
    ],
  },
  {
    id: "fashion",
    label: "服饰鞋包",
    noun: "件",
    styles: [
      {
        id: "still",
        label: "质感静物",
        line: "面料纹理清楚，褶皱自然，中性背景，阴影柔和。",
        lettering: "画面上用少而有设计感的标题字。不要密密麻麻，不要水印和乱码。",
        titleLine: "用有设计感的标题字当主标题，字要少。",
        sellLine: "不要写产品名称。用标题字写一两句材质或版型，不要编不存在的尺码表。",
        coverLine: "用有设计感的标题字做标题，字少。",
        polishPhoto: "以这张参考图为本：版型、颜色和材质不要换。中性背景，柔和阴影，面料或皮质纹理清楚，褶皱自然，不要僵硬。不要画成绿植或机器。",
        polishBare: "按产品名称画这件服饰、鞋或包。纹理清楚，中性背景，褶皱自然。不要画成绿植。",
        person: "这张以静物为主。如果要手，只用来展示面料或皮质，不要挡版型。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余突出面料和版型，中性背景。不要画绿植和车间。",
        speech: "这是服饰、鞋或包。讲材质和版型。不要编没有给出的尺码。",
        film: "人拿着这件服饰或包介绍。中性背景，面料清楚，不要换款。",
      },
      {
        id: "wear",
        label: "穿搭上身",
        line: "人物穿着或拿着，产品仍是焦点，不要换款。",
        lettering: "画面上用少而有设计感的标题字。不要密密麻麻，不要水印和乱码。",
        titleLine: "用有设计感的标题字当主标题，字要少。",
        sellLine: "不要写产品名称。用标题字写一两句上身效果，不要编尺码表。",
        coverLine: "用有设计感的标题字做标题，字少。",
        polishPhoto: "以这张参考图为本：款式和颜色不要换。人物穿着或拎着它，产品仍是焦点，版型要看清。背景用干净的室内墙、街道或棚拍，不要杂乱。不要画成绿植。",
        polishBare: "按产品名称画这件服饰被穿着或拿着的样子。款式清楚，背景干净。不要换款。",
        person: "这张必须带上相关人物。人物穿着或展示这件单品，姿态自然，产品仍是焦点，不要换款，不要抢成纯人像。",
        placeNote: "这张如果要求保持白底或不要场景，就不要加场景。其余可以让人物穿着或拿着，款式必须和参考一致。不要画绿植和工业车间。",
        speech: "这是穿搭。讲上身效果和材质。不要编没有给出的尺码。",
        film: "人穿着或拿着这件单品对着镜头介绍。款式完整，不要换款，不要花草抢戏。",
      },
    ],
  },
]

function posterStyle(tradeId, lookId) {
  const trade = POSTER_TRADES.find((item) => item.id === tradeId) || POSTER_TRADES[0]
  const style = trade.styles.find((item) => item.id === lookId) || trade.styles[0]
  return { trade, style }
}

function clipNote(value, limit) {
  return String(value || "").trim().slice(0, limit)
}

function customLookStyle(trade, lookNote) {
  const family = trade.styles[0]
  const label = lookNote
  return {
    id: "",
    label,
    line: label,
    lettering: family.lettering,
    titleLine: family.titleLine,
    sellLine: family.sellLine,
    coverLine: family.coverLine,
    polishPhoto: `以这张参考图为本：款式、颜色和造型必须还能认出是同一件，不要换成别的产品。产品按「${trade.label}」来理解。设计风格按手填的来：${label}。去掉脏点和杂乱，产品仍是画面中心。`,
    polishBare: `按产品名称画这件「${trade.label}」。设计风格按手填的来：${label}。产品完整、清楚，不要画成无关的东西。`,
    person: `这张必须带上相关人物。动作要符合「${trade.label}」，也要符合这个风格：${label}。不要挡住产品，不要抢戏。`,
    placeNote: `这张如果要求保持白底或不要场景，就不要加场景。其余场景按手填的风格来：${label}。并且要适合「${trade.label}」。`,
    speech: `这是「${trade.label}」。画面和口气按手填的风格：${label}。讲它是什么、怎么用。不要编疗效和没有给出的数字。`,
    film: `人拿着这件「${trade.label}」对着镜头介绍。画面按手填的风格：${label}。产品清楚，不要换成别的商品。`,
  }
}

function customPairStyle(tradeNote, lookNote) {
  const tradeLabel = tradeNote || "按产品名称判断的品类"
  const lookLabel = lookNote || "干净、产品清楚、适合上架"
  return {
    trade: { id: "", label: tradeLabel, noun: "件" },
    style: {
      id: "",
      label: lookLabel,
      line: lookLabel,
      lettering: "画面上用少而清楚的标题字。不要密密麻麻，不要水印和乱码。",
      titleLine: "用清楚的标题字当主标题，字要少、要好看。",
      sellLine: "不要写产品名称。用清楚的标题字写一两句和这个产品有关的卖点或用法，不确定的数字不要编。",
      coverLine: "用清楚的标题字做标题，字少、好看。",
      polishPhoto: `以这张参考图为本：款式、颜色和造型必须还能认出是同一件。产品类型按手填的来：${tradeLabel}。设计风格按手填的来：${lookLabel}。去掉脏点和杂乱，产品仍是画面中心。`,
      polishBare: `按产品名称画这件产品。类型是「${tradeLabel}」，风格是「${lookLabel}」。产品完整、清楚，不要画成无关的东西。`,
      person: `这张必须带上相关人物。动作要符合「${tradeLabel}」的用法，画面气质按「${lookLabel}」。不要挡住产品，不要抢戏。`,
      placeNote: `这张如果要求保持白底或不要场景，就不要加场景。其余场景按「${lookLabel}」来，并且要适合「${tradeLabel}」。`,
      speech: `这是「${tradeLabel}」。设计气质按「${lookLabel}」。讲它是什么、怎么用。不要编疗效和没有给出的数字。`,
      film: `人拿着这件「${tradeLabel}」对着镜头介绍。画面气质按「${lookLabel}」。产品清楚，不要换成别的商品。`,
    },
  }
}

function directionOf(board) {
  const tradeNote = clipNote(board && board.tradeNote, 40)
  const lookNote = clipNote(board && board.lookNote, 80)
  const trade = POSTER_TRADES.find((item) => item.id === (board && board.trade)) || null
  const style = trade && trade.styles.find((item) => item.id === (board && board.look)) || null
  if (trade && style) {
    return {
      trade,
      style,
      plant: trade.id === "plant",
      settled: trade.id === "plant" && style.id === "lush",
    }
  }
  if (trade && lookNote) {
    return {
      trade,
      style: customLookStyle(trade, lookNote),
      plant: trade.id === "plant",
      settled: false,
    }
  }
  if (trade) {
    const fallback = trade.styles[0]
    return {
      trade,
      style: fallback,
      plant: trade.id === "plant",
      settled: trade.id === "plant" && fallback.id === "lush",
    }
  }
  if (tradeNote || lookNote) {
    const made = customPairStyle(tradeNote, lookNote)
    return { trade: made.trade, style: made.style, plant: false, settled: false }
  }
  const fallback = posterStyle("plant", "lush")
  return { trade: fallback.trade, style: fallback.style, plant: true, settled: true }
}

function styleCatalog() {
  return POSTER_TRADES.map((trade) => ({
    id: trade.id,
    label: trade.label,
    noun: trade.noun,
    styles: trade.styles.map((style) => ({
      id: style.id,
      label: style.label,
      line: style.line,
    })),
  }))
}

function settledPlant(board) {
  return directionOf(board).settled
}

function posterMainSize(quality) {
  return castPixels(posterQuality(quality), "1:1")
}

function posterDetailSize(quality) {
  return castPixels(posterQuality(quality), "9:16")
}

const MAINS = [
  { id: "white", title: "白底主图", angle: "正面平视", line: "正方形商品主图。纯白背景，商品居中、完整、清楚。", place: "这张保持白底，不要加场景和人物。" },
  { id: "front", title: "正面", angle: "正面微微俯视", line: "正方形商品主图。看清正面的完整造型。", place: "参考图只是单张产品，给它配一个家里适合使用的角落，自然光。" },
  { id: "angle", title: "角度", angle: "45 度侧面", line: "正方形商品主图。从这个侧面看清结构和轮廓。", place: "参考图只是单张产品，给它配一个户外或窗边的合适场景。" },
  { id: "scene", title: "场景", angle: "使用时的中景", line: "正方形商品主图。产品在被使用，仍然是画面中心。", place: "加上一个和这件产品相称的人做摆拍，人物正在使用或展示它，不要挡住产品。" },
  { id: "point", title: "卖点", angle: "略低的特写", line: "正方形商品主图。突出最主要的一个卖点。", place: "加上一双手做摆拍，让人看清产品怎么拿、怎么用。" },
]

const DETAILS = [
  { id: "hero", title: "首屏卖点", angle: "正面居中", line: "竖版详情首屏。产品是主角，像抖店详情第一屏。", place: "参考图只是单张产品，放进一个干净、适合它的陈列场景。" },
  { id: "angles", title: "多角度", angle: "正面和侧面各一", line: "竖版详情。同一件产品的正面、侧面放在一张图里。", place: "背景保持干净，把角度写清楚，不要再堆一个复杂场景。" },
  { id: "close", title: "细节", angle: "局部特写", line: "竖版详情。放大材质或关键局部。", place: "特写周围可以带一点使用时的环境，不要把产品拍丢。" },
  { id: "size", title: "尺寸", angle: "正面带参照", line: "竖版详情。表现产品的大小和比例。", place: "旁边放一个能对比大小的人或日常物品，方便看尺寸。" },
  { id: "place", title: "使用场景", angle: "环境中的全身或全貌", line: "竖版详情。让人看懂它用在什么地方。", place: "按这件产品随机选一个合适的生活场景放进去，不要用纯白底。" },
  { id: "care", title: "养护", angle: "使用中的近景", line: "竖版详情。表现怎么使用、怎么照料。", place: "加上一个相称的人，摆出正在使用或整理它的姿势。" },
  { id: "pack", title: "包装配件", angle: "俯拍", line: "竖版详情。展示包装和能从照片里看出来的配件。看不出来就只画包装，不要编造赠品。", place: "放在桌面上俯拍，像开箱摆拍。" },
  { id: "spec", title: "参数", angle: "正面偏一侧", line: "竖版详情。一边是产品，一边是能确定的特点。不确定的参数不要写死。", place: "背景干净，把版面留给花体字说明。" },
  { id: "crop", title: "细节截取", angle: "随机裁切局部", line: "竖版详情。从产品上随机截取一两处最有辨识度的局部放大来看，像从原图裁出来的细节。", place: "只留局部特写，不要整株或整件入画，背景干净。" },
  { id: "roots", title: "根系", angle: "根部或球根特写", line: "竖版详情。根据产品图推断并画出它的根系、球根或根部结构，让人看清底下长什么样。", place: "如果是球根或盆栽植物就画球根和根系；如果不是植物，就画底部结构或内部骨架，不要编造不存在的器官。" },
  { id: "pot", title: "上盆过程", angle: "分步近景", line: "竖版详情。表现怎么放进花盆或怎么安置到位，可以分一两步。", place: "如果是盆栽植物就画上盆、覆土、摆正；如果不是植物，就画安装、摆放或装进容器的过程。" },
  { id: "scenes", title: "场景合集", angle: "多场景拼贴", line: "竖版详情。把这件产品摆放在客厅、窗边、书桌、阳台、玄关等不同位置的样子，收进同一张图里，做成一张整体的场景合集。", place: "像海报拼贴或分格合集：每个格子里是同一件产品放在不同生活位置，版式统一、好看，产品始终能认出是同一件，不要散成互不相关的拼图。" },
]

function posterRoot() {
  const dir = path.join(app.getPath("userData"), "posters")
  fs.mkdirSync(path.join(dir, "refs"), { recursive: true })
  return dir
}

function emptyBoard() {
  return {
    name: "",
    brief: "",
    files: [],
    sources: [],
    mains: [],
    details: [],
    speech: "",
    videoJobId: "",
    videoTaskId: "",
    scriptJobId: "",
    projectId: "",
    savedAt: "",
    versions: [],
    versionId: "",
    edits: {},
    run: null,
    lock: null,
    seal: null,
    quality: "2K",
    units: 1,
    trade: "plant",
    look: "lush",
  }
}

function normalizeSeal(seal) {
  if (!seal || typeof seal !== "object") return null
  const name = String(seal.name || "").trim().slice(0, 20)
  const pathValue = String(seal.path || "").trim()
  if (!name || !pathValue) return null
  return { name, path: pathValue }
}

function presentSeal(seal) {
  const next = normalizeSeal(seal)
  if (!next) return null
  const image = shownImage(posterRoot(), next.path)
  if (!image) return null
  return { name: next.name, path: image.path, url: image.url }
}

function editKey(group, id) {
  const key = group === "details" ? "details" : "mains"
  return `${key}:${String(id || "").trim()}`
}

function normalizeEdits(map) {
  if (!map || typeof map !== "object") return {}
  const next = {}
  for (const [key, list] of Object.entries(map)) {
    if (!/^(mains|details):[^\s]+$/.test(String(key || ""))) continue
    next[key] = (Array.isArray(list) ? list : []).map((item, index) => {
      if (!item || typeof item !== "object") return null
      const pathValue = String(item.path || "").trim()
      if (!pathValue) return null
      return {
        id: String(item.id || "").trim() || `e-${index + 1}`,
        at: String(item.at || ""),
        note: String(item.note || "").slice(0, 200),
        title: String(item.title || "").slice(0, 40),
        path: pathValue,
      }
    }).filter(Boolean).slice(-8)
  }
  return next
}

function presentEdits(board) {
  const dir = posterRoot()
  const out = {}
  for (const [key, list] of Object.entries(normalizeEdits(board && board.edits))) {
    const shown = list.map((item) => {
      const image = shownImage(dir, item.path)
      if (!image) return null
      return {
        id: item.id,
        at: item.at,
        note: item.note,
        title: item.title,
        path: image.path,
        url: image.url,
      }
    }).filter(Boolean)
    if (shown.length) out[key] = shown
  }
  return out
}

function pushSlotEdit(board, group, id, entry) {
  const key = editKey(group, id)
  board.edits = normalizeEdits(board.edits)
  const list = board.edits[key] || []
  list.push({
    id: `e-${Date.now().toString(36)}`,
    at: new Date().toISOString(),
    note: String(entry && entry.note || "").slice(0, 200),
    title: String(entry && entry.title || "").slice(0, 40),
    path: String(entry && entry.path || "").trim(),
  })
  board.edits[key] = list.filter((item) => item.path).slice(-8)
  return board
}

function normalizePathList(list, limit) {
  return (Array.isArray(list) ? list : [])
    .map((item) => String(item || "").trim())
    .filter(Boolean)
    .slice(0, Math.max(1, Number(limit) || 2))
}

function normalizeLock(lock) {
  if (!lock || typeof lock !== "object") return null
  const product = normalizePathList(lock.product, 2)
  const pot = normalizePathList(lock.pot, 2)
  if (!product.length && !pot.length) return null
  return { product, pot }
}

function presentLock(lock) {
  const next = normalizeLock(lock)
  if (!next) return null
  const dir = posterRoot()
  return {
    product: next.product.map((rel) => shownImage(dir, rel)).filter(Boolean),
    pot: next.pot.map((rel) => shownImage(dir, rel)).filter(Boolean),
  }
}

function lockKind(value) {
  return value === "pot" ? "pot" : "product"
}

function ensureLock(board) {
  board.lock = normalizeLock(board.lock) || { product: [], pot: [] }
  if (!Array.isArray(board.lock.product)) board.lock.product = []
  if (!Array.isArray(board.lock.pot)) board.lock.pot = []
  return board.lock
}

function importLockImages(kind, filePaths) {
  const board = readBoard()
  const slot = lockKind(kind)
  const lock = ensureLock(board)
  const allowed = new Set([".png", ".jpg", ".jpeg", ".webp"])
  const list = Array.isArray(filePaths) ? filePaths : []
  let added = 0
  list.forEach((file, index) => {
    if (lock[slot].length >= 2) return
    const source = path.resolve(String(file || ""))
    const ext = path.extname(source).toLowerCase()
    if (!allowed.has(ext)) return
    if (!fs.existsSync(source) || !fs.statSync(source).isFile()) return
    allowSource(source)
    const dest = path.join(posterRoot(), "refs", `lock-${slot}-${Date.now().toString(36)}-${index}${ext}`)
    fs.copyFileSync(source, dest)
    allowSource(dest)
    const image = presentImage(posterRoot(), path.relative(posterRoot(), dest))
    if (!image) return
    lock[slot].push(image.path)
    added += 1
  })
  if (!added && list.length) throw new Error(slot === "pot" ? "只能放入包装或规格图片。" : "只能放入产品锁定图。")
  board.lock = normalizeLock(lock)
  return presentBoard(writeBoard(board))
}

function saveLockCrop(kind, payload) {
  const board = readBoard()
  const slot = lockKind(kind)
  const lock = ensureLock(board)
  if (lock[slot].length >= 2) throw new Error(slot === "pot" ? "包装规格最多 2 张。" : "产品锁定最多 2 张。")
  const dataUrl = String(payload && payload.dataUrl || "")
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i)
  if (!match) throw new Error("裁切结果没有存下来。可以再框一次。")
  const ext = match[1].toLowerCase() === "jpg" || match[1].toLowerCase() === "jpeg" ? ".jpg" : `.${match[1].toLowerCase()}`
  const bytes = Buffer.from(match[2], "base64")
  if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error("裁切结果太大了。缩小框选范围再试。")
  const dest = path.join(posterRoot(), "refs", `lock-${slot}-crop-${Date.now().toString(36)}${ext}`)
  fs.writeFileSync(dest, bytes)
  allowSource(dest)
  const image = presentImage(posterRoot(), path.relative(posterRoot(), dest))
  if (!image) throw new Error("裁切结果没有存下来。可以再框一次。")
  lock[slot].push(image.path)
  board.lock = normalizeLock(lock)
  return presentBoard(writeBoard(board))
}

function dropLockImage(kind, rel) {
  const board = readBoard()
  const slot = lockKind(kind)
  const lock = ensureLock(board)
  const target = String(rel || "")
  lock[slot] = lock[slot].filter((item) => item !== target)
  const file = fileInside(posterRoot(), target)
  if (file && String(path.basename(file)).startsWith("lock-")) {
    try { fs.unlinkSync(file) } catch { /* 列表里先拿掉 */ }
  }
  board.lock = normalizeLock(lock)
  return presentBoard(writeBoard(board))
}

function normalizeRun(run) {
  if (!run || typeof run !== "object") return null
  return {
    active: Boolean(run.active),
    withVideo: Boolean(run.withVideo),
    quality: posterQuality(run.quality),
    personIds: (Array.isArray(run.personIds) ? run.personIds : []).map((item) => String(item || "")).filter(Boolean).slice(0, 40),
    nameIds: (Array.isArray(run.nameIds) ? run.nameIds : []).map((item) => String(item || "")).filter(Boolean).slice(0, 40),
    at: String(run.at || ""),
  }
}

function presentRun(run) {
  const next = normalizeRun(run)
  if (!next) return null
  return next
}

function slotReady(board, key, id) {
  const hit = (board[key] || []).find((item) => item && item.id === id)
  return Boolean(hit && fileInside(posterRoot(), hit.path))
}

function readySlot(board, key, id) {
  const hit = (board[key] || []).find((item) => item && item.id === id)
  if (!hit || !fileInside(posterRoot(), hit.path)) return null
  return presentSlot(posterRoot(), hit)
}

function slotCopy(item) {
  if (!item || typeof item !== "object") return null
  const pathValue = String(item.path || "").trim()
  if (!pathValue) return null
  return {
    id: String(item.id || "").slice(0, 40),
    title: String(item.title || "").slice(0, 40),
    path: pathValue,
  }
}

function normalizeVersions(list) {
  if (!Array.isArray(list)) return []
  return list.map((item, index) => {
    if (!item || typeof item !== "object") return null
    const id = String(item.id || "").trim() || `v-${index + 1}`
    const mains = (Array.isArray(item.mains) ? item.mains : []).map(slotCopy).filter(Boolean)
    const details = (Array.isArray(item.details) ? item.details : []).map(slotCopy).filter(Boolean)
    return {
      id,
      at: String(item.at || ""),
      label: String(item.label || `版本 ${index + 1}`).slice(0, 40),
      mains,
      details,
      speech: String(item.speech || "").slice(0, 400),
      videoJobId: String(item.videoJobId || ""),
      videoTaskId: String(item.videoTaskId || ""),
      scriptJobId: String(item.scriptJobId || ""),
    }
  }).filter(Boolean).slice(0, 20)
}

function migrateVersions(board) {
  board.versions = normalizeVersions(board.versions)
  if (board.versions.length) {
    if (!board.versions.some((item) => item.id === board.versionId)) {
      board.versionId = board.versions[board.versions.length - 1].id
    }
    return board
  }
  if (!(board.mains || []).length && !(board.details || []).length) {
    board.versionId = ""
    return board
  }
  const id = `v-${Date.now().toString(36)}`
  board.versions = [{
    id,
    at: new Date().toISOString(),
    label: "版本 1",
    mains: (board.mains || []).map(slotCopy).filter(Boolean),
    details: (board.details || []).map(slotCopy).filter(Boolean),
    speech: String(board.speech || "").slice(0, 400),
    videoJobId: String(board.videoJobId || ""),
    videoTaskId: String(board.videoTaskId || ""),
    scriptJobId: String(board.scriptJobId || ""),
  }]
  board.versionId = id
  return board
}

function readBoard() {
  const file = path.join(posterRoot(), "board.json")
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"))
    return migrateVersions({ ...emptyBoard(), ...(saved && typeof saved === "object" ? saved : {}) })
  } catch {
    return emptyBoard()
  }
}

function writeBoard(board) {
  const next = migrateVersions({ ...emptyBoard(), ...board })
  next.files = (Array.isArray(next.files) ? next.files : [])
    .filter((item) => item && typeof item.path === "string" && item.path)
    .slice(0, 8)
    .map((item) => ({ path: item.path, name: String(item.name || "").slice(0, 80) }))
  delete next.facts
  next.sources = (Array.isArray(next.sources) ? next.sources : []).filter((item) => typeof item === "string").slice(0, 12)
  next.mains = (Array.isArray(next.mains) ? next.mains : []).map(slotCopy).filter(Boolean)
  next.details = (Array.isArray(next.details) ? next.details : []).map(slotCopy).filter(Boolean)
  next.versions = normalizeVersions(next.versions)
  if (next.versions.length && !next.versions.some((item) => item.id === next.versionId)) {
    next.versionId = next.versions[next.versions.length - 1].id
  }
  if (!next.versions.length) next.versionId = ""
  next.scriptJobId = resolveJob(next.scriptJobId) ? String(next.scriptJobId) : ""
  next.run = normalizeRun(next.run)
  next.lock = normalizeLock(next.lock)
  next.seal = normalizeSeal(next.seal)
  next.edits = normalizeEdits(next.edits)
  next.quality = posterQuality(next.quality)
  next.units = posterUnits(next.units)
  next.tradeNote = clipNote(next.tradeNote, 40)
  next.lookNote = clipNote(next.lookNote, 80)
  const trade = POSTER_TRADES.find((item) => item.id === next.trade) || null
  const style = trade && trade.styles.find((item) => item.id === next.look) || null
  next.trade = trade ? trade.id : ""
  next.look = style ? style.id : ""
  if (next.trade) next.tradeNote = ""
  if (next.look) next.lookNote = ""
  fs.writeFileSync(path.join(posterRoot(), "board.json"), JSON.stringify(next, null, 2))
  snapshotBoard(next)
  return next
}

function presentVersions(board) {
  return normalizeVersions(board && board.versions).map((item) => ({
    id: item.id,
    label: item.label,
    at: item.at,
    mains: item.mains.length,
    details: item.details.length,
    hasSpeech: Boolean(item.speech),
    hasVideo: Boolean(item.videoTaskId),
  }))
}

function recordPosterVersion(board) {
  const mains = (board.mains || []).map(slotCopy).filter(Boolean)
  const details = (board.details || []).map(slotCopy).filter(Boolean)
  if (!mains.length && !details.length) return board
  board.versions = normalizeVersions(board.versions)
  const previous = board.versions.find((item) => item.id === board.versionId)
  if (previous) previous.scriptJobId = String(board.scriptJobId || previous.scriptJobId || "")
  const id = `v-${Date.now().toString(36)}`
  const label = `版本 ${board.versions.length + 1}`
  board.versions.push({
    id,
    at: new Date().toISOString(),
    label,
    mains,
    details,
    speech: String(board.speech || "").slice(0, 400),
    videoJobId: String(board.videoJobId || ""),
    videoTaskId: String(board.videoTaskId || ""),
    scriptJobId: "",
  })
  board.scriptJobId = ""
  board.versionId = id
  return board
}

function patchCurrentVersion(board) {
  board.versions = normalizeVersions(board.versions)
  const current = board.versions.find((item) => item.id === board.versionId)
    || board.versions[board.versions.length - 1]
  if (!current) {
    if ((board.mains || []).length || (board.details || []).length) recordPosterVersion(board)
    return board
  }
  current.speech = String(board.speech || "").slice(0, 400)
  current.videoJobId = String(board.videoJobId || "")
  current.videoTaskId = String(board.videoTaskId || "")
  current.scriptJobId = String(board.scriptJobId || "")
  board.versionId = current.id
  return board
}

function applyVersion(board, version) {
  if (!version) return board
  board.mains = (version.mains || []).map(slotCopy).filter(Boolean)
  board.details = (version.details || []).map(slotCopy).filter(Boolean)
  board.speech = String(version.speech || "")
  board.videoJobId = String(version.videoJobId || "")
  board.videoTaskId = String(version.videoTaskId || "")
  board.scriptJobId = String(version.scriptJobId || "")
  board.versionId = version.id
  return board
}

function selectPosterVersion(id) {
  const board = readBoard()
  const version = normalizeVersions(board.versions).find((item) => item.id === String(id || ""))
  if (!version) throw new Error("找不到这一版。")
  applyVersion(board, version)
  return presentBoard(writeBoard(board))
}

function snapshotBoard(board) {
  const dir = board && board.projectId && resolveJob(board.projectId)
  if (!dir) return
  const copy = { ...board }
  delete copy.facts
  fs.writeFileSync(path.join(dir, "poster-board.json"), JSON.stringify(copy, null, 2))
}

function jobTitle(dir) {
  try {
    const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
    return String(record.name || "").trim().slice(0, 40)
  } catch {
    return ""
  }
}

function adoptFile(source, prefix) {
  const ext = path.extname(source).toLowerCase()
  if (![".png", ".jpg", ".jpeg", ".webp"].includes(ext)) return ""
  const dest = path.join(posterRoot(), "refs", `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}${ext}`)
  fs.copyFileSync(source, dest)
  return path.relative(posterRoot(), dest)
}

function titledFiles(dir) {
  if (!dir || !fs.existsSync(dir)) return []
  return fs.readdirSync(dir)
    .filter((name) => /\.(png|jpe?g|webp)$/i.test(name))
    .sort()
    .map((name) => ({
      file: path.join(dir, name),
      title: name.replace(/^\d+-/, "").replace(/\.[^.]+$/, ""),
    }))
}

function boardFromPack(dir, id) {
  const pack = readPack(dir) || {}
  const root = posterPackRoot(dir) || dir
  const board = emptyBoard()
  board.projectId = id
  board.name = String(pack.name || jobTitle(dir) || "").slice(0, 40)
  board.savedAt = String(pack.at || "")
  const speechFile = path.join(root, "口播.txt")
  if (fs.existsSync(speechFile)) board.speech = fs.readFileSync(speechFile, "utf8").trim().slice(0, 400)
  titledFiles(path.join(root, "主图")).forEach((item) => {
    const spec = MAINS.find((slot) => slot.title === item.title)
    const rel = adoptFile(item.file, "mains")
    if (!rel) return
    board.mains.push({ id: spec ? spec.id : item.title, title: spec ? spec.title : item.title, path: rel })
  })
  titledFiles(path.join(root, "详情图")).forEach((item) => {
    const spec = DETAILS.find((slot) => slot.title === item.title)
    const rel = adoptFile(item.file, "details")
    if (!rel) return
    board.details.push({ id: spec ? spec.id : item.title, title: spec ? spec.title : item.title, path: rel })
  })
  titledFiles(path.join(root, "产品图")).forEach((item) => {
    const rel = adoptFile(item.file, "src")
    if (rel) board.sources.push(rel)
  })
  return board
}

function beginPoster() {
  snapshotBoard(readBoard())
  return presentBoard(writeBoard(emptyBoard()))
}

function openPosterProject(id) {
  const dir = resolveJob(String(id || ""))
  if (!dir) throw new Error("找不到这个商品图项目。")
  let record = {}
  try { record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8")) } catch { record = {} }
  if (!record.poster) throw new Error("这不是商品图项目。")
  const title = jobTitle(dir)
  const current = readBoard()
  if (current.projectId === id) {
    if (title) current.name = title
    return presentBoard(writeBoard(current))
  }
  const snapFile = path.join(dir, "poster-board.json")
  if (fs.existsSync(snapFile)) {
    const saved = JSON.parse(fs.readFileSync(snapFile, "utf8"))
    saved.projectId = id
    if (title) saved.name = title
    const presented = presentBoard(writeBoard(saved))
    if (presented.mains.length || presented.details.length || presented.sources.length) return presented
  }
  const packed = boardFromPack(dir, id)
  if (title) packed.name = title
  return presentBoard(writeBoard(packed))
}

function shownImage(dir, rel) {
  const image = presentImage(dir, rel)
  if (!image) return null
  const file = fileInside(dir, image.path)
  if (file) allowSource(file)
  return image
}

function presentSlot(dir, slot) {
  const image = shownImage(dir, slot && slot.path)
  if (!image) return null
  return { id: slot.id, title: slot.title || "", path: image.path, url: image.url }
}

function presentBoard(board) {
  const dir = posterRoot()
  const fromDisk = !board
  let current = migrateVersions(board || readBoard())
  if (fromDisk && current.versions.length) {
    let raw = {}
    try { raw = JSON.parse(fs.readFileSync(path.join(dir, "board.json"), "utf8")) } catch { raw = {} }
    if (!Array.isArray(raw.versions) || !raw.versions.length) current = writeBoard(current)
  }
  return {
    name: String(current.name || ""),
    brief: String(current.brief || ""),
    files: (current.files || []).map((item) => {
      const rel = item && item.path
      if (!fileInside(dir, rel)) return null
      return { path: rel, name: String(item.name || path.basename(rel)).slice(0, 80) }
    }).filter(Boolean),
    sources: (current.sources || []).map((rel) => shownImage(dir, rel)).filter(Boolean),
    mains: (current.mains || []).map((slot) => presentSlot(dir, slot)).filter(Boolean),
    details: (current.details || []).map((slot) => presentSlot(dir, slot)).filter(Boolean),
    speech: String(current.speech || ""),
    videoJobId: String(current.videoJobId || ""),
    videoTaskId: String(current.videoTaskId || ""),
    projectId: resolveJob(current.projectId) ? String(current.projectId) : "",
    scriptJobId: resolveJob(current.scriptJobId) ? String(current.scriptJobId) : "",
    savedAt: String(current.savedAt || ""),
    versionId: String(current.versionId || ""),
    versions: presentVersions(current),
    edits: presentEdits(current),
    run: presentRun(current.run),
    lock: presentLock(current.lock),
    seal: presentSeal(current.seal),
    quality: posterQuality(current.quality || (current.run && current.run.quality)),
    units: posterUnits(current.units),
    trade: (POSTER_TRADES.find((item) => item.id === current.trade) || {}).id || "",
    look: (() => {
      const trade = POSTER_TRADES.find((item) => item.id === current.trade)
      const style = trade && trade.styles.find((item) => item.id === current.look)
      return style ? style.id : ""
    })(),
    tradeNote: clipNote(current.tradeNote, 40),
    lookNote: clipNote(current.lookNote, 80),
    styleCatalog: styleCatalog(),
    qualities: QUALITY_TIERS.slice(),
    mainPlan: MAINS.map((item) => item.title),
    detailPlan: DETAILS.map((item) => item.title),
  }
}

function savePoster(patch) {
  const board = readBoard()
  if (patch && Object.prototype.hasOwnProperty.call(patch, "name")) {
    board.name = String(patch.name || "").trim().slice(0, 40)
  }
  if (patch && Object.prototype.hasOwnProperty.call(patch, "brief")) {
    board.brief = String(patch.brief || "").trim().slice(0, 800)
  }
  return presentBoard(writeBoard(board))
}

function importPosters(filePaths) {
  const board = readBoard()
  const allowed = new Set([".png", ".jpg", ".jpeg", ".webp"])
  const list = Array.isArray(filePaths) ? filePaths : []
  list.forEach((file, index) => {
    if (board.sources.length >= 12) return
    const source = path.resolve(String(file || ""))
    const ext = path.extname(source).toLowerCase()
    if (!allowed.has(ext)) return
    if (!fs.existsSync(source) || !fs.statSync(source).isFile()) return
    allowSource(source)
    const dest = path.join(posterRoot(), "refs", `src-${Date.now().toString(36)}-${index}${ext}`)
    fs.copyFileSync(source, dest)
    allowSource(dest)
    const image = presentImage(posterRoot(), path.relative(posterRoot(), dest))
    if (image) board.sources.push(image.path)
  })
  if (!board.sources.length && list.length) throw new Error("只能放入图片。")
  return presentBoard(writeBoard(board))
}

function importPosterPaste(items) {
  const files = []
  const temps = []
  const types = { "image/png": ".png", "image/jpeg": ".jpg", "image/jpg": ".jpg", "image/webp": ".webp" }
  ;(Array.isArray(items) ? items : []).forEach((item, index) => {
    if (typeof item === "string" && item) {
      files.push(item)
      return
    }
    if (!item || typeof item !== "object" || Array.isArray(item)) return
    if (item.path) {
      files.push(String(item.path))
      return
    }
    if (item.data == null) return
    let bytes
    try { bytes = Buffer.from(item.data) } catch { return }
    if (!bytes.length || bytes.length > 40 * 1024 * 1024) return
    const typed = types[String(item.type || "").toLowerCase()]
    const sniffed = bytes[0] === 0x89 && bytes[1] === 0x50 ? ".png" : bytes[0] === 0xff && bytes[1] === 0xd8 ? ".jpg" : bytes.slice(0, 4).toString() === "RIFF" && bytes.slice(8, 12).toString() === "WEBP" ? ".webp" : ""
    const ext = typed || sniffed
    if (!ext) return
    const dest = path.join(posterRoot(), "refs", `paste-${Date.now().toString(36)}-${index}${ext}`)
    fs.writeFileSync(dest, bytes)
    temps.push(dest)
    files.push(dest)
  })
  try {
    if (!files.length) throw new Error("剪切板里没有图片。")
    return importPosters(files)
  } finally {
    temps.forEach((file) => {
      try { fs.unlinkSync(file) } catch { /* 已经拷进产品图 */ }
    })
  }
}

function dropPoster(rel) {
  const board = readBoard()
  const target = String(rel || "")
  board.sources = board.sources.filter((item) => item !== target)
  const file = fileInside(posterRoot(), target)
  if (file) {
    try { fs.unlinkSync(file) } catch { /* 列表里先拿掉 */ }
  }
  return presentBoard(writeBoard(board))
}

function dropPosterSlot(group, id) {
  const key = group === "details" ? "details" : "mains"
  const slotId = String(id || "").trim()
  if (!slotId) throw new Error("先选中一张图。")
  if (generateLock || rewriteLock) throw new Error("正在生成，等这一轮结束后再删。")
  const board = readBoard()
  const list = Array.isArray(board[key]) ? board[key] : []
  if (!list.some((item) => item && item.id === slotId)) throw new Error("这张图已经不在了。")
  board[key] = list.filter((item) => !(item && item.id === slotId))
  board.edits = normalizeEdits(board.edits)
  delete board.edits[editKey(key, slotId)]
  syncCurrentVersionSlots(board)
  return presentBoard(writeBoard(board))
}

const DATA_EXT = new Set([".txt", ".md", ".csv", ".tsv", ".json", ".xlsx", ".docx", ".pdf", ".png", ".jpg", ".jpeg", ".webp"])

function importPosterFiles(filePaths) {
  const board = readBoard()
  const list = Array.isArray(filePaths) ? filePaths : []
  let added = 0
  list.forEach((file) => {
    if (board.files.length >= 8) return
    const source = path.resolve(String(file || ""))
    const ext = path.extname(source).toLowerCase()
    if (!DATA_EXT.has(ext)) return
    if (!fs.existsSync(source) || !fs.statSync(source).isFile()) return
    if (fs.statSync(source).size > 20 * 1024 * 1024) return
    const dest = path.join(posterRoot(), "refs", `data-${Date.now().toString(36)}-${added}${ext}`)
    fs.copyFileSync(source, dest)
    board.files.push({ path: path.relative(posterRoot(), dest), name: path.basename(source).slice(0, 80) })
    added += 1
  })
  if (!added && list.length) throw new Error("这些资料放不进来。可以传文字、表格、文档、PDF 或截图。")
  return presentBoard(writeBoard(board))
}

function dropPosterFile(rel) {
  const board = readBoard()
  const target = String(rel || "")
  board.files = board.files.filter((item) => item.path !== target)
  const file = fileInside(posterRoot(), target)
  if (file) {
    try { fs.unlinkSync(file) } catch { /* 列表里先拿掉 */ }
  }
  return presentBoard(writeBoard(board))
}

function unzipEntry(file, entry) {
  try {
    return execFileSync("unzip", ["-p", file, entry], { timeout: 8000, maxBuffer: 2 * 1024 * 1024 }).toString("utf8")
  } catch {
    return ""
  }
}

function plainXml(xml) {
  return String(xml || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim()
}

function xlsxText(file) {
  const shared = []
  const strings = unzipEntry(file, "xl/sharedStrings.xml")
  for (const block of strings.match(/<si[\s\S]*?<\/si>/g) || []) {
    const parts = [...block.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((item) => item[1])
    shared.push(plainXml(parts.join("")))
  }
  const sheets = []
  for (const name of ["sheet1.xml", "sheet2.xml", "sheet3.xml"]) {
    const xml = unzipEntry(file, `xl/worksheets/${name}`)
    if (!xml) continue
    const rows = []
    for (const row of xml.match(/<row[\s\S]*?<\/row>/g) || []) {
      const cells = []
      for (const cell of row.match(/<c[\s\S]*?<\/c>/g) || []) {
        const value = (cell.match(/<v>([\s\S]*?)<\/v>/) || [])[1] || ""
        cells.push(/\st="s"/.test(cell) ? (shared[Number(value)] || "") : plainXml(value))
      }
      if (cells.some(Boolean)) rows.push(cells.join("\t"))
    }
    if (rows.length) sheets.push(rows.join("\n"))
  }
  return sheets.join("\n")
}

function dataUrl(file) {
  const bytes = fs.readFileSync(file)
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) return ""
  const mime = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" }[path.extname(file).slice(1).toLowerCase()]
  if (!mime) return ""
  return `data:${mime};base64,${bytes.toString("base64")}`
}

function pdfImage(file) {
  const dest = path.join(os.tmpdir(), `pianxi-pdf-${Date.now().toString(36)}.png`)
  try {
    execFileSync("sips", ["-s", "format", "png", file, "--out", dest], { timeout: 15000 })
    const url = fs.existsSync(dest) ? dataUrl(dest) : ""
    try { fs.unlinkSync(dest) } catch { /* 预览用完即删 */ }
    return url
  } catch {
    try { fs.unlinkSync(dest) } catch { /* 没有预览 */ }
    return ""
  }
}

function materialOf(item) {
  const file = fileInside(posterRoot(), item && item.path)
  if (!file) return null
  const name = String(item.name || path.basename(file))
  const ext = path.extname(file).toLowerCase()
  if ([".txt", ".md", ".csv", ".tsv", ".json"].includes(ext)) {
    return { name, text: fs.readFileSync(file, "utf8").slice(0, 6000) }
  }
  if (ext === ".xlsx") return { name, text: xlsxText(file).slice(0, 6000) }
  if (ext === ".docx") return { name, text: plainXml(unzipEntry(file, "word/document.xml")).slice(0, 6000) }
  if (ext === ".pdf") {
    const image = pdfImage(file)
    return image ? { name, image } : { name, text: "" }
  }
  if ([".png", ".jpg", ".jpeg", ".webp"].includes(ext)) {
    const image = dataUrl(file)
    return image ? { name, image } : null
  }
  return null
}

async function analyzeMaterials(board) {
  const brief = String(board.brief || "").trim()
  const files = Array.isArray(board.files) ? board.files : []
  const notes = []
  const images = []
  if (brief) notes.push(`手写补充：${brief}`)
  for (const item of files) {
    const material = materialOf(item)
    if (!material) continue
    if (material.text) notes.push(`文件「${material.name}」：${material.text}`)
    else if (material.image && images.length < 4) images.push({ name: material.name, url: material.image })
    else if (!material.text && !material.image) notes.push(`文件「${material.name}」没有读出内容。`)
  }
  const text = notes.join("\n\n").slice(0, 12000)
  const readable = notes.some((line) => line.startsWith("手写补充：") || (line.startsWith("文件「") && !line.endsWith("没有读出内容。")))
  if (!readable && !images.length) throw new Error("这些资料没有读出来。换一份文字、表格、文档或截图再试。")
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来生成。")
  const instruction = [
    "你在整理一件商品的上架资料，供后面画主图和详情图使用。",
    "只根据给出的手写补充、文件文字和图片。",
    "整理成短句，保留这些方面里确实出现过的内容：卖点、尺寸、材质、颜色、适用、养护、包装、参数。",
    "没有写到的方面写「未提供」。数字、尺寸、功效和认证只保留原文，不要换算，不要补充。",
    "输出一段中文，800 字以内。",
  ].join("\n")
  const content = [{ type: "text", text: text || "没有手写文字，请只看后面的资料图片。" }]
  images.forEach((item, index) => {
    content.push({ type: "text", text: `第 ${index + 1} 张资料图是「${item.name}」。` })
    content.push({ type: "image_url", image_url: { url: item.url } })
  })
  return trackRemote({
    name: "分析产品资料",
    model: arkModel("language", "doubao-seed-2-0-pro-260215"),
    url: PROMPT_URL,
    sent: { prompt: instruction, kind: "产品资料", quality: "", images: images.map((item) => ({ label: item.name, detail: "资料", url: "" })) },
  }, async (patch) => {
    let response
    try {
      response = await fetch(PROMPT_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: arkModel("language", "doubao-seed-2-0-pro-260215"),
          thinking: { type: "disabled" },
          max_tokens: 900,
          messages: [
            { role: "system", content: instruction },
            { role: "user", content },
          ],
        }),
        signal: AbortSignal.timeout(90000),
      })
    } catch (error) {
      if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new Error("资料分析超时了。可以再试一次。")
      }
      throw new Error("没有连上文字模型。检查一下网络后再试。")
    }
    patch({ status: response.status })
    const body = await response.text()
    if (!response.ok) throw new Error("资料没有分析完。可以再试一次。")
    let payload
    try { payload = JSON.parse(body) } catch { throw new Error("资料没有分析完。可以再试一次。") }
    const message = payload && payload.choices && payload.choices[0] && payload.choices[0].message
    const facts = String(message && message.content || "").replace(/```/g, "").trim().slice(0, 800)
    if (facts.length < 4) throw new Error("资料没有分析完。可以再试一次。")
    patch(textCharge(payload && payload.usage) || {})
    patch({ detail: "资料已整理" })
    return facts
  })
}

function shuffleIds(specs) {
  const list = (specs || []).map((item) => item.id).filter(Boolean)
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const hold = list[i]
    list[i] = list[j]
    list[j] = hold
  }
  return list
}

function pickIds(specs, minCount, maxCount) {
  const list = shuffleIds(specs)
  if (!list.length) return new Set()
  const low = Math.max(1, Math.min(Number(minCount) || 1, list.length))
  const high = Math.max(low, Math.min(Number(maxCount) || low, list.length))
  const count = low + Math.floor(Math.random() * (high - low + 1))
  return new Set(list.slice(0, count))
}

function pickNameSlots(specs) {
  return pickIds(specs, 1, Math.min(2, (specs || []).length || 1))
}

function pickPersonSlots(specs) {
  const eligible = (specs || []).filter((item) => item && item.id && item.id !== "white")
  if (eligible.length <= 3) return pickIds(eligible, Math.min(2, eligible.length), Math.min(3, eligible.length))
  return pickIds(eligible, 4, Math.min(6, eligible.length))
}

function resolveLockFiles(board) {
  const lock = normalizeLock(board && board.lock) || { product: [], pot: [] }
  const dir = posterRoot()
  const product = lock.product.map((rel) => fileInside(dir, rel)).filter(Boolean)
  const pot = lock.pot.map((rel) => fileInside(dir, rel)).filter(Boolean)
  return { product, pot }
}

function unitsPromptLine(units, productCount) {
  const n = posterUnits(units)
  const refs = Math.max(0, Number(productCount) || 0)
  if (n <= 1) return "本张画面只出现 1 个同款商品，做成单品构图，不要堆多个。"
  const layout = refs >= 2
    ? `锁定参考里若有多张产品图，把它们一起用进这一张的排版设计，按 ${n} 个商品做成一组组合画面。`
    : `这 ${n} 个商品必须是同款同长相，做成一组组合排版（可并排、前后层次、三角或对角），主体都要能看清。`
  return `本张画面必须出现 ${n} 个同款商品，不要只画 1 个。${layout}`
}

const SEAL_PLACES = [
  "随机把这张品牌卡自然放在桌面上，靠近产品一侧，像真实陈列摆件。",
  "随机把这张品牌卡立在植物或产品旁边，轻靠花盆或桌角。",
  "随机把这张品牌卡斜放在前景桌沿或台面上，略靠前但不要挡住产品主体。",
  "随机把这张品牌卡靠在花盆边缘或底座旁，像随手摆放的店招卡。",
]

function sealPlaceLine() {
  return SEAL_PLACES[Math.floor(Math.random() * SEAL_PLACES.length)]
}

function sealCardPrompt(name, board) {
  const title = String(name || "").trim() || "品牌"
  const plant = directionOf(board).plant
  return [
    `生成一张精美的实体品牌展示卡，卡片正面用好看的中文花体字写「${title}」。`,
    "正方形构图，卡片居中，像桌面上的小立牌或名片式品牌卡。",
    plant
      ? "材质有质感（纸质、轻薄亚克力或木纹底座均可），设计干净高级，配色清新，适合摆在绿植旁或桌面上做陈列。"
      : "材质有质感（纸质、轻薄亚克力或金属底座均可），设计干净利落，适合摆在产品旁或台面上做陈列。",
    plant
      ? "浅色干净背景，不要人物，不要其他绿植或产品抢戏，不要水印和乱码。"
      : "浅色干净背景，不要人物，不要其他产品抢戏，不要水印和乱码。",
    "文字清晰可辨，整张图就是这张卡的产品照。",
  ].join("\n")
}

function sealPromptLines(map) {
  if (!map || !map.seal) return []
  const name = String(map.seal.name || "").trim() || "品牌"
  return [
    `图${map.seal.index}是品牌防盗展示卡「${name}」。`,
    "必须把这张卡原样放进本张画面里做陈列，作为防盗标记。",
    sealPlaceLine(),
    "卡片上的文字和样式保持与参考图一致，不要改成别的牌子；卡片要能看清，但不要抢产品主体、不要挡住产品。",
  ]
}

function lockPromptLines(map, units, noun) {
  const lines = []
  const product = (map && map.product) || []
  const pot = (map && map.pot) || []
  const n = posterUnits(units)
  const plant = noun !== "件"
  lines.push(unitsPromptLine(n, product.length))
  if (!product.length && !pot.length && !(map && map.seal)) return lines
  if (product.length || pot.length) {
    lines.push("下面按图序锁定本轮不能大变的元素，优先级高于普通发挥。")
    product.forEach((item, index) => {
      const which = product.length > 1 ? `（第${index + 1}张）` : ""
      lines.push(plant
        ? `图${item.index}是产品本身的长相参考${which}：品种、叶片形态、颜色和整体长相必须跟它一致，整轮主图和详情图都不要换成别的样子。`
        : `图${item.index}是产品本身的长相参考${which}：款式、结构、材质、颜色和整体长相必须跟它一致，整轮主图和详情图都不要换成别的样子。`)
    })
    pot.forEach((item, index) => {
      lines.push(`图${item.index}是花盆形状参考${pot.length > 1 ? `（第${index + 1}张）` : ""}：盆的外形、口沿、高矮比例和材质感必须跟它一致，整轮所有图里的花盆都不要换另一种。`)
    })
    if (map && map.angle) {
      lines.push(plant
        ? `图${map.angle.index}是本张角度用的产品实拍，用来把握这一张的朝向和构图；产品长相仍以锁定图为准，花盆形状也以锁定图为准。`
        : `图${map.angle.index}是本张角度用的产品实拍，用来把握这一张的朝向和构图；产品长相仍以锁定图为准。`)
    }
    if (n > 1 && product.length) {
      lines.push(`画面里的 ${n} 个商品都按锁定产品长相来画，规格统一，不要每个各画一套。`)
    }
    lines.push(plant
      ? "锁定的产品长相和花盆形状整轮保持统一，不要每张图各画一套。"
      : "锁定的产品长相整轮保持统一，不要每张图各画一套。")
  } else if (map && map.angle) {
    lines.push(`图${map.angle.index}是本张角度用的产品实拍，用来把握这一张的朝向和构图。`)
  }
  lines.push(...sealPromptLines(map))
  return lines
}

function posterPrompt(board, spec, hasPhoto, options) {
  const name = board.name || "这件产品"
  const brief = String(board.facts || board.brief || "").trim()
  const picked = directionOf(board)
  const settled = picked.trade.id === "plant" && picked.style.id === "lush"
  const plant = picked.trade.id === "plant"
  const style = picked.style
  const lockMap = options && options.lockMap
  const locked = Boolean(lockMap && ((lockMap.product || []).length || (lockMap.pot || []).length))
  const photo = locked
    ? (plant
      ? "参考图里已经标好了锁定的产品和花盆；本张按锁定要求来画，不要另起一套长相。"
      : "参考图里已经标好了锁定的产品；本张按锁定要求来画，不要另起一套长相。")
    : (hasPhoto
      ? "参考图是单张产品图，没有场景。款式、颜色和造型保持能认出是同一件，不要换成别的产品。"
      : "没有实拍图，按产品名称来画这一件。")
  const polish = settled
    ? (hasPhoto || locked
      ? [
        locked
          ? "以锁定参考图为本：产品长相和花盆形状必须统一；场景、角度和花体字按本张要求来。"
          : "以这张参考图为本：款式、品种、颜色和大致造型必须还能认出是同一件，不要换成别的产品。",
        "原片常常不够枝繁叶茂、蓬松感和长势也不够。请在参考图之上加强整体长势：叶子更密、更蓬松，植株相对饱满、规整，有枝繁叶茂的感觉；可以适度自由发挥，但不要夸张到换了一种长相。",
        "各角度的叶片朝向、疏密和轮廓要彼此协调，不要出现某个角度叶子明显歪掉、空掉或和其他角度对不上的问题，整体看起来顺、饱满、整齐。",
        "每一张都按该参考图的曝光再整体提亮一点，光线更通透，不要灰蒙蒙。",
        "叶片上、盆面上的脏点、灰尘、水渍、泥土印或破损斑都要去掉；发黄发蔫的叶子修到健康清楚。",
        "先把产品本身修饱满、提亮、去脏，再配场景和文字，不要把原片里的瘦弱、脏乱、灰暗直接搬上成品。",
      ].join("")
      : "画面要干净、提亮、饱满、规整。如果是绿植，叶子要健康蓬松、长势好、有枝繁叶茂的感觉，各角度叶子不要乱；盆面也要干净。")
    : ((hasPhoto || locked) ? style.polishPhoto : style.polishBare)
  const units = posterUnits(options && Object.prototype.hasOwnProperty.call(options, "units")
    ? options.units
    : (board && board.units))
  const lockLines = lockPromptLines(lockMap, units, picked.trade.noun)
  const styleLine = settled ? "" : `设计风格：${picked.trade.label}，${picked.style.label}。`
  const placeNote = settled ? "" : style.placeNote
  if (spec.plain) {
    return [
      `产品：${name}。`,
      styleLine,
      `这张图的角度：${spec.angle}。`,
      spec.line,
      spec.place,
      placeNote,
      ...lockLines,
      photo,
      polish,
    ].filter(Boolean).join("\n")
  }
  const detail = brief
    ? `这些是核对过的资料。和这张图有关的卖点、尺寸和数据可以写进${plant ? "花体字" : "标题字"}，标成未提供的不要写上画面。没有出现的数字不要编：${brief}`
    : (plant
      ? "没有给出高度、尺寸和具体数字时，花体字不要编数字，尺寸就写「尺寸以实物为准」。"
      : "没有给出高度、尺寸和具体数字时，标题字不要编数字。")
  const detailPage = Boolean(options && options.detailPage)
  const nameOn = !detailPage || Boolean(options && options.nameOn)
  const withPerson = Boolean(options && options.withPerson)
  const words = detailPage
    ? (nameOn
      ? `这张可以写上产品名称「${name}」。${settled ? "用花体字当主标题，字要少、要好看。" : style.titleLine}`
      : `这张不要写产品名称「${name}」。${settled ? "根据上面的产品特征，用花体字自由排布一两句卖点、材质、用法或场景文案，版式可以活泼一点。" : style.sellLine}`)
    : (settled ? "用有设计感的花体字做标题，描述这件商品。字要少、要好看，像海报标题。" : style.coverLine)
  const person = withPerson
    ? (settled
      ? "这张必须带上相关人物，并且产品和环境细节都要交代清楚。人物要和当前产品自然相处，例如在观赏这株花卉、带着欣赏的神情看它，或者正在给它浇水、照料；不要挡住产品主体，也不要抢戏。"
      : style.person)
    : "这张不要加人。就算上面写了人物或摆拍，这张也不要画人，把产品和细节拍清楚即可。"
  return [
    `产品：${name}。`,
    styleLine,
    `这张图的角度：${spec.angle}。`,
    spec.line,
    spec.place,
    placeNote,
    ...lockLines,
    photo,
    polish,
    person,
    settled ? "画面上一定要有花体字。不要密密麻麻，不要水印和乱码。" : style.lettering,
    words,
    detail,
    "不要编造疗效和认证。",
  ].filter(Boolean).join("\n")
}

function buildLockMap(board, angleFile, options) {
  const files = resolveLockFiles(board)
  const product = []
  const pot = []
  const refs = []
  const push = (abs, bucket) => {
    if (!abs || refs.includes(abs)) return
    refs.push(abs)
    bucket.push({ index: refs.length, file: abs })
  }
  files.product.forEach((file) => push(file, product))
  files.pot.forEach((file) => push(file, pot))
  let angle = null
  if (angleFile && !refs.includes(angleFile)) {
    refs.push(angleFile)
    angle = { index: refs.length, file: angleFile }
  }
  let seal = null
  if (options && options.withSeal) {
    const ready = normalizeSeal(board && board.seal)
    const sealFile = ready ? fileInside(posterRoot(), ready.path) : ""
    if (sealFile && !refs.includes(sealFile)) {
      refs.push(sealFile)
      seal = { index: refs.length, file: sealFile, name: ready.name }
    } else if (sealFile) {
      seal = { index: refs.indexOf(sealFile) + 1, file: sealFile, name: ready.name }
    }
  }
  return { product, pot, angle, seal, refs }
}

async function ensureSealCard(board, name, size) {
  const label = String(name || "").trim().slice(0, 20)
  if (!label) throw new Error("先写上防盗卡名称。")
  const existing = normalizeSeal(board.seal)
  if (existing && existing.name === label && fileInside(posterRoot(), existing.path)) {
    board.seal = existing
    return board.seal
  }
  const dest = path.join(posterRoot(), "refs", `seal-${Date.now().toString(36)}.png`)
  await generateStill({
    prompt: sealCardPrompt(label, board),
    dest,
    size: size || posterMainSize("1K"),
    name: "生成防盗卡",
    kind: "防盗卡",
    detail: "防盗卡已保存",
    emptyError: "先写上防盗卡名称。",
  })
  const image = presentImage(posterRoot(), path.relative(posterRoot(), dest))
  if (!image) throw new Error("防盗卡没有存下来。可以再试一次。")
  board.seal = { name: label, path: image.path }
  writeBoard(board)
  return board.seal
}

async function paintSlot(board, key, spec, referenceFile, size, logName, options) {
  const dest = path.join(posterRoot(), "refs", `${key}-${spec.id}-${Date.now().toString(36)}.png`)
  const withSeal = Boolean(options && options.withSeal) && !spec.plain && spec.id !== "white"
  const lockMap = buildLockMap(board, referenceFile || "", { withSeal })
  const hasPhoto = Boolean(lockMap.refs.length || referenceFile)
  await generateStill({
    prompt: posterPrompt(board, spec, hasPhoto, { ...(options || {}), withSeal, lockMap }),
    referenceFile: lockMap.refs.length ? "" : referenceFile,
    referenceFiles: lockMap.refs,
    dest,
    size,
    name: logName,
    kind: spec.title,
    detail: "图已保存",
    emptyError: "先写上产品名称。",
  })
  const image = presentImage(posterRoot(), path.relative(posterRoot(), dest))
  if (!image) throw new Error("图生成了，但没有存下来。可以再试一次。")
  if (key === "sources") {
    board.sources = [image.path]
    writeBoard(board)
    return { id: spec.id, title: spec.title, path: image.path, url: image.url }
  }
  const slot = { id: spec.id, title: spec.title, path: image.path }
  const list = board[key]
  const index = list.findIndex((item) => item.id === spec.id)
  if (index >= 0) list[index] = slot
  else list.push(slot)
  writeBoard(board)
  return presentSlot(posterRoot(), slot)
}

function findSlotSpec(group, id) {
  const list = group === "details" ? DETAILS : MAINS
  return list.find((item) => item.id === id) || null
}

function rewritePrompt(board, spec, note, options) {
  const name = board.name || "这件产品"
  const change = String(note || "").trim()
  const hasRef = Boolean(options && options.hasRef)
  const hasTarget = Boolean(options && options.hasTarget)
  const lines = [
    "这是一次局部改图，不是重新按模板另画一张。",
    `产品：${name}。当前这张是「${spec.title}」。`,
    "第一张参考图就是当前这张成品。请严格按下面的用户要求改一版，用来替换现在这张。",
  ]
  if (hasRef && hasTarget) {
    lines.push(
      "第二张参考图是用户框出的「正确参考」：这块的样子、材质、形状是要对齐的标准。",
      "第三张参考图是用户框出的「要改区域」：这块目前不对，请把第三张这块改成跟第二张正确参考一致的样子，并自然接到整张成品里。",
      "只改第三张对应的那一块；其余构图、场景、文字尽量保持接近第一张。",
    )
  } else if (hasTarget || hasRef) {
    // 只框了一处：这一处就是要按提示词改的地方，不是整张重画。
    lines.push(
      "第二张参考图是用户框出的「要改区域」。请严格按【用户要求】只改这一块，把这块改到符合要求。",
      "框选以外的构图、场景、产品和花体字尽量保持接近第一张，不要整张另起炉灶。",
    )
  }
  lines.push(
    `【用户要求】${change}`,
    "【执行】把上面【用户要求】当作最高优先级；只改要求里点到的地方。",
    "没提到的构图、场景、裁切方式和花体字尽量保持接近原图。",
    "产品款式、颜色和主体必须还能认出是同一件，不要换成别的产品。",
    "画面上仍要有好看的花体字，不要密密麻麻，不要水印和乱码。",
    "不要编造疗效和认证。",
  )
  return lines.join("\n")
}

function saveRewriteCrop(dataUrl) {
  const raw = String(dataUrl || "").trim()
  const match = raw.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i)
  if (!match) throw new Error("框选参考没有准备好。")
  const ext = match[1].toLowerCase() === "png" ? ".png" : match[1].toLowerCase() === "webp" ? ".webp" : ".jpg"
  const bytes = Buffer.from(match[2], "base64")
  if (!bytes.length || bytes.length > 20 * 1024 * 1024) throw new Error("框选参考太大了。再框小一点。")
  const dest = path.join(posterRoot(), "refs", `rewrite-crop-${Date.now().toString(36)}${ext}`)
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, bytes)
  allowSource(dest)
  return dest
}

function syncCurrentVersionSlots(board) {
  board.versions = normalizeVersions(board.versions)
  const current = board.versions.find((item) => item.id === board.versionId)
    || board.versions[board.versions.length - 1]
  if (!current) return board
  current.mains = (board.mains || []).map(slotCopy).filter(Boolean)
  current.details = (board.details || []).map(slotCopy).filter(Boolean)
  current.speech = String(board.speech || "").slice(0, 400)
  current.videoJobId = String(board.videoJobId || "")
  current.videoTaskId = String(board.videoTaskId || "")
  current.scriptJobId = String(board.scriptJobId || current.scriptJobId || "")
  return board
}

let rewriteLock = null

async function rewritePosterSlot(group, id, note, onStatus, options) {
  const key = group === "details" ? "details" : "mains"
  const slotId = String(id || "").trim()
  const change = String(note || "").trim()
  let refCropDataUrl = String((options && (options.refCropDataUrl || options.cropDataUrl)) || "")
  let targetCropDataUrl = String((options && options.targetCropDataUrl) || "")
  // 只框了一处时，这一处一律按「要改区域」处理，用提示词改它。
  if (refCropDataUrl && !targetCropDataUrl) {
    targetCropDataUrl = refCropDataUrl
    refCropDataUrl = ""
  }
  if (!slotId) throw new Error("先选中一张图。")
  if (!change) throw new Error("先写一下要怎么改这张图。")
  if (generateLock || rewriteLock) throw new Error("正在生成，等这一轮结束后再改。")
  const board = readBoard()
  const hit = (board[key] || []).find((item) => item && item.id === slotId)
  if (!hit || !fileInside(posterRoot(), hit.path)) throw new Error("这张图还没有，先生成出来再改。")
  const spec = findSlotSpec(key, slotId) || {
    id: slotId,
    title: hit.title || (key === "details" ? "详情图" : "主图"),
    angle: "按原图",
    line: key === "details" ? "竖版详情图。" : "正方形商品主图。",
  }
  const reference = fileInside(posterRoot(), hit.path)
  const refCropFile = refCropDataUrl ? saveRewriteCrop(refCropDataUrl) : ""
  const targetCropFile = targetCropDataUrl ? saveRewriteCrop(targetCropDataUrl) : ""
  const refs = [reference]
  if (refCropFile) refs.push(refCropFile)
  if (targetCropFile) refs.push(targetCropFile)
  const quality = posterQuality(board.quality || (board.run && board.run.quality))
  const size = key === "details" ? posterDetailSize(quality) : posterMainSize(quality)
  const tell = (status) => { if (typeof onStatus === "function") onStatus(status) }
  rewriteLock = (async () => {
    tell({ label: `正在按你的要求改「${spec.title}」。`, done: 0, total: 1 })
    // 先把当前成品记进改动记录，方便回退。
    pushSlotEdit(board, key, slotId, { path: hit.path, note: change, title: spec.title })
    writeBoard(board)
    const dest = path.join(posterRoot(), "refs", `${key}-${spec.id}-edit-${Date.now().toString(36)}.png`)
    await generateStill({
      prompt: rewritePrompt(board, spec, change, {
        hasRef: Boolean(refCropFile),
        hasTarget: Boolean(targetCropFile),
      }),
      referenceFiles: refs,
      dest,
      size,
      name: key === "details" ? "改详情图" : "改主图",
      kind: spec.title,
      detail: "改好的图已保存",
      emptyError: "先写一下要怎么改这张图。",
    })
    const image = presentImage(posterRoot(), path.relative(posterRoot(), dest))
    if (!image) throw new Error("图生成了，但没有存下来。可以再试一次。")
    const slot = { id: spec.id, title: spec.title, path: image.path }
    const fresh = readBoard()
    const list = fresh[key]
    const index = list.findIndex((item) => item.id === spec.id)
    if (index >= 0) list[index] = slot
    else list.push(slot)
    syncCurrentVersionSlots(fresh)
    if (fresh.projectId) ensurePosterProject(fresh)
    else writeBoard(fresh)
    tell({ label: `「${spec.title}」已经换好了。`, done: 1, total: 1, ready: { group: key, item: presentSlot(posterRoot(), slot) } })
    return presentBoard(readBoard())
  })().finally(() => {
    rewriteLock = null
  })
  return rewriteLock
}

function restorePosterEdit(group, id, editId) {
  const key = group === "details" ? "details" : "mains"
  const slotId = String(id || "").trim()
  const want = String(editId || "").trim()
  if (!slotId || !want) throw new Error("先选一条改动记录。")
  if (generateLock || rewriteLock) throw new Error("正在生成，等这一轮结束后再还原。")
  const board = readBoard()
  const list = board[key] || []
  const hit = list.find((item) => item && item.id === slotId)
  if (!hit) throw new Error("这张图还没有。")
  const edits = normalizeEdits(board.edits)[editKey(key, slotId)] || []
  const entry = edits.find((item) => item.id === want)
  if (!entry || !fileInside(posterRoot(), entry.path)) throw new Error("这条改动记录已经找不到了。")
  // 还原前先把当前图记下来，避免一还原就丢。
  if (hit.path && hit.path !== entry.path) {
    pushSlotEdit(board, key, slotId, {
      path: hit.path,
      note: "还原前的当前图",
      title: hit.title || entry.title,
    })
  }
  const index = list.findIndex((item) => item.id === slotId)
  list[index] = { id: slotId, title: hit.title || entry.title || "", path: entry.path }
  board[key] = list
  syncCurrentVersionSlots(board)
  return presentBoard(writeBoard(board))
}

function dropPosterEdit(group, id, editId) {
  const key = group === "details" ? "details" : "mains"
  const slotId = String(id || "").trim()
  const want = String(editId || "").trim()
  if (!slotId || !want) throw new Error("先选一条改动记录。")
  const board = readBoard()
  const mapKey = editKey(key, slotId)
  board.edits = normalizeEdits(board.edits)
  const list = board.edits[mapKey] || []
  board.edits[mapKey] = list.filter((item) => item.id !== want)
  if (!board.edits[mapKey].length) delete board.edits[mapKey]
  return presentBoard(writeBoard(board))
}

function extraDetailPrompt(board, note, options) {
  const name = board.name || "这件产品"
  const change = String(note || "").trim()
  const seal = options && options.seal
  const lines = [
    "这是一张新的竖版详情图，按用户要求加一页，不是整轮重做。",
    `产品：${name}。`,
    "竖版详情，比例大约 9:16。产品是主角，完整、清楚。",
    "参考图是用户选中的主图或产品原图。产品的款式、颜色和造型必须跟参考图一致，不要换成别的商品。",
  ]
  if (seal) {
    lines.push(
      `另有一张品牌防盗展示卡「${seal.name}」作为参考图。必须把这张卡原样放进画面里做陈列。`,
      sealPlaceLine(),
      "卡片上的文字和样式保持与参考图一致，不要改成别的牌子；卡片要能看清，但不要抢产品主体。",
    )
  }
  lines.push(
    `【用户要求】${change}`,
    "【执行】把上面【用户要求】当作最高优先级来设计这一页详情。",
    "画面上可有好看的花体字，不要密密麻麻，不要水印和乱码。",
    "不要编造疗效和认证。",
  )
  return lines.join("\n")
}

async function addPosterDetail(note, referencePath, onStatus) {
  const change = String(note || "").trim()
  const refRel = String(referencePath || "").trim()
  if (!change) throw new Error("先写一下这一页详情要画什么。")
  if (!refRel) throw new Error("先选一张参考图。")
  if (generateLock || rewriteLock) throw new Error("正在生成，等这一轮结束后再加。")
  const board = readBoard()
  if ((board.details || []).length >= 24) throw new Error("详情图已经够多了。先删几张再加。")
  const fromMain = (board.mains || []).some((item) => item && item.path === refRel)
  const fromSource = (board.sources || []).includes(refRel)
  if (!fromMain && !fromSource) throw new Error("参考图要从主图或产品原图里选。")
  const reference = fileInside(posterRoot(), refRel)
  if (!reference) throw new Error("这张参考图还没有准备好。")
  const seal = normalizeSeal(board.seal)
  const sealFile = seal ? fileInside(posterRoot(), seal.path) : ""
  const refs = [reference]
  if (sealFile && sealFile !== reference) refs.push(sealFile)
  const tell = (status) => { if (typeof onStatus === "function") onStatus(status) }
  const id = `extra-${Date.now().toString(36)}`
  const title = change.replace(/\s+/g, " ").slice(0, 12) || "加页详情"
  rewriteLock = (async () => {
    tell({ label: `正在加详情图「${title}」。`, done: 0, total: 1 })
    const dest = path.join(posterRoot(), "refs", `details-${id}.png`)
    await generateStill({
      prompt: extraDetailPrompt(board, change, sealFile ? { seal } : null),
      referenceFile: refs.length === 1 ? refs[0] : "",
      referenceFiles: refs.length > 1 ? refs : [],
      dest,
      size: posterDetailSize(board.quality),
      name: "加详情图",
      kind: title,
      detail: "图已保存",
      emptyError: "先写一下这一页详情要画什么。",
    })
    const image = presentImage(posterRoot(), path.relative(posterRoot(), dest))
    if (!image) throw new Error("图生成了，但没有存下来。可以再试一次。")
    const fresh = readBoard()
    const slot = { id, title, path: image.path }
    fresh.details = [...(fresh.details || []), slot]
    syncCurrentVersionSlots(fresh)
    if (fresh.projectId) ensurePosterProject(fresh)
    else writeBoard(fresh)
    tell({ label: `详情图「${title}」好了。`, done: 1, total: 1, ready: { group: "details", item: presentSlot(posterRoot(), slot) } })
    return presentBoard(readBoard())
  })().finally(() => {
    rewriteLock = null
  })
  return rewriteLock
}

function referenceFile(board, index) {
  const list = board.sources || []
  if (!list.length) return ""
  const rel = list[(Number(index) || 0) % list.length]
  return rel ? fileInside(posterRoot(), rel) : ""
}

async function writeSpeech(board) {
  const key = readSettings().arkKey.trim()
  if (!key) throw new Error("还没有方舟 API Key。到设置里填上，再来生成。")
  const name = board.name || "这件产品"
  const source = String(board.facts || board.brief || "").trim()
  const brief = source ? `资料：${source}。` : ""
  const instruction = [
    "你在写一条 15 秒的产品口播。只输出口播稿，不要解释，不要加标题。",
    `产品：${name}。${brief}`,
    "大约 60 个字，按每秒 4 个字。对着镜头做带货介绍，讲清这一个产品。",
    "开头把产品请上来。用切换到下一款的口气，带上产品名。可以像「我们接下来再给大家上一款」接产品名，也可以像「再给大家切换到这一款」接产品名。不要说「来，大伙往这看」，可以说「大伙往这看」。不要说「今天」，也不要写成「今天给你们带的这款是」再加产品名。",
    settledPlant(board) ? "" : directionOf(board).style.speech,
    "不要编造疗效、认证和没有给出的精确数字。口语，像真人在说。",
  ].filter(Boolean).join("\n")
  return trackRemote({
    name: "产品口播稿",
    model: arkModel("language", "doubao-seed-2-0-pro-260215"),
    url: PROMPT_URL,
    sent: { prompt: instruction, kind: "产品口播", quality: "", images: [] },
  }, async (patch) => {
    let response
    try {
      response = await fetch(PROMPT_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          model: arkModel("language", "doubao-seed-2-0-pro-260215"),
          thinking: { type: "disabled" },
          max_tokens: 400,
          messages: [
            { role: "system", content: instruction },
            { role: "user", content: name },
          ],
        }),
        signal: AbortSignal.timeout(90000),
      })
    } catch (error) {
      if (error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new Error("口播稿超时了。可以再试一次。")
      }
      throw new Error("没有连上文字模型。检查一下网络后再试。")
    }
    patch({ status: response.status })
    const body = await response.text()
    if (!response.ok) throw new Error("口播稿没有写好。可以再试一次。")
    let payload
    try { payload = JSON.parse(body) } catch { throw new Error("口播稿没有写好。可以再试一次。") }
    const content = payload && payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content
    const speech = String(content || "").replace(/^```[\s\S]*?\n/, "").replace(/```$/, "").trim()
    if (speech.length < 8) throw new Error("口播稿没有写好。可以再试一次。")
    patch(textCharge(payload && payload.usage) || {})
    patch({ detail: "口播稿已写好" })
    return speech
  })
}

function filmPrompt(board, speech, shots) {
  const name = board.name || "这件产品"
  const lines = [
    "花括号里的字是台词。画面里的人用普通话按顺序亲口说出来，一个字都不要改，人声要清楚。按当前情节配上相应的背景音乐，烘托说话的氛围，音乐不要盖过人声。",
    "不要把花括号里的口播台词印成字幕，也不要另外编一句口播字幕。口播只用人声说出来。",
    "如果参考图上本来就有卖点、标题、参数这类产品文案，镜头切到或演到这张参考图对应的画面时，要把图上的这些文案做进画面里：内容跟参考图一致，一个字都不要改。文案不要一下子全蹦出来，要跟着视频播放，像正被一笔一笔写出来、慢慢写完那样出现，最后停在参考图上的完整文字。换镜头时，下一张参考图上的文案也用同样的慢写方式重新写出来。这和口播字幕不是一回事。参考图上没有字的，就不要硬加字。",
    "整段时长 15 秒。画面是正方形 1:1，产品和人都要完整落在方画幅里。这是一条带货口播，对着镜头介绍这一个产品。",
    `台词：{${speech}}`,
    `画面与故事：人拿着「${name}」对着镜头做产品介绍。产品的款式、颜色和造型跟参考图一致，不要换成别的商品。可以在这些参考图的场景和角度之间切换，产品始终是画面中心。切到某一张参考图时，若那张图上有产品文案，就在当前画面用慢慢写出的方式，把同样的文案写到完整。`,
    settledPlant(board) ? "" : directionOf(board).style.film,
  ].filter(Boolean)
  ;(shots || []).forEach((shot, index) => {
    const where = shot.group === "details" ? "详情图" : "主图"
    lines.push(`@图像${index + 1} 是${where}「${shot.title || "产品图"}」。它是商品照片，不是人物的脸。按这张图本身的产品来，不要换成别的产品。若图上有产品文案，镜头用到这张图时，让这些文案在画面里慢慢写出来，直到写成参考图上的完整文字。`)
  })
  return lines.join("\n")
}

function videoShots(board, mainIds) {
  const wanted = (Array.isArray(mainIds) ? mainIds : [])
    .map((id) => String(id || "").trim())
    .filter(Boolean)
  const fromIds = []
  for (const id of wanted) {
    const item = (board.mains || []).find((slot) => slot && slot.id === id && fileInside(posterRoot(), slot.path))
    if (!item || fromIds.some((shot) => shot.path === item.path)) continue
    fromIds.push({ path: item.path, title: item.title || "", group: "mains" })
    if (fromIds.length >= 4) break
  }
  if (fromIds.length) return fromIds
  const preferred = ["white", "front", "scene", "point", "angle"]
  const chosen = []
  for (const id of preferred) {
    const item = (board.mains || []).find((slot) => slot && slot.id === id && fileInside(posterRoot(), slot.path))
    if (!item || chosen.some((shot) => shot.path === item.path)) continue
    chosen.push({ path: item.path, title: item.title || "", group: "mains" })
    if (chosen.length >= 4) break
  }
  if (chosen.length) return chosen
  for (const item of board.mains || []) {
    if (!item || !fileInside(posterRoot(), item.path)) continue
    if (chosen.some((shot) => shot.path === item.path)) continue
    chosen.push({ path: item.path, title: item.title || "", group: "mains" })
    if (chosen.length >= 4) break
  }
  return chosen
}

function posterTitle(board) {
  return String(board && board.name || "").trim().slice(0, 40) || "产品图"
}

function safeFolder(name) {
  const cleaned = String(name || "").replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40)
  if (!cleaned || cleaned === "." || cleaned === "..") return "产品图"
  return cleaned
}

function posterCoverFile(board) {
  const preferred = ["front", "scene", "white", "angle", "point", "hero"]
  const slots = []
  for (const id of preferred) {
    const hit = (board.mains || []).find((item) => item && item.id === id)
      || (board.details || []).find((item) => item && item.id === id)
    if (hit) slots.push(hit)
  }
  for (const item of [...(board.mains || []), ...(board.details || [])]) {
    if (item && !slots.some((slot) => slot.path === item.path)) slots.push(item)
  }
  for (const item of slots) {
    const file = fileInside(posterRoot(), item && item.path)
    if (file) return file
  }
  for (const rel of board.sources || []) {
    const file = fileInside(posterRoot(), rel)
    if (file) return file
  }
  return ""
}

function ensurePosterProject(board) {
  const title = posterTitle(board)
  let dir = board.projectId && resolveJob(board.projectId)
  if (!dir) {
    const job = createBlankJob(title)
    dir = path.join(jobsRoot(), job.id)
    board.projectId = job.id
    board.savedAt = ""
  } else {
    try { renameJob(board.projectId, title) } catch { /* 名字留着旧的也行 */ }
  }
  const file = path.join(dir, "result.json")
  const record = JSON.parse(fs.readFileSync(file, "utf8"))
  record.poster = true
  record.name = title
  const cover = placePosterCover(dir, board)
  if (cover) record.frames = [{ at: 0, path: cover }]
  fs.writeFileSync(file, JSON.stringify(record, null, 2))
  writeBoard(board)
  return dir
}

function placePosterCover(dir, board) {
  const source = posterCoverFile(board)
  if (!source) return ""
  allowSource(source)
  const frames = path.join(dir, "frames")
  fs.mkdirSync(frames, { recursive: true })
  const dest = path.join(frames, "cover.png")
  try {
    fs.copyFileSync(source, dest)
    allowSource(dest)
    return dest
  } catch {
    return source
  }
}

function readPack(dir) {
  try { return JSON.parse(fs.readFileSync(path.join(dir, "poster-pack.json"), "utf8")) } catch { return null }
}

function packLocation(dir, name) {
  const folder = safeFolder(name)
  const root = path.resolve(dir, folder)
  const base = path.resolve(dir)
  if (root !== base && !root.startsWith(base + path.sep)) throw new Error("这个名字没法当成文件夹。")
  return { folder, root }
}

function copyShots(dir, items) {
  fs.mkdirSync(dir, { recursive: true })
  const copied = []
  ;(items || []).forEach((item, index) => {
    const rel = typeof item === "string" ? item : item && item.path
    const file = fileInside(posterRoot(), rel)
    if (!file) return
    const ext = path.extname(file) || ".png"
    const title = safeFolder(typeof item === "string" ? "产品图" : (item.title || "图片"))
    const dest = path.join(dir, `${String(index + 1).padStart(2, "0")}-${title}${ext}`)
    fs.copyFileSync(file, dest)
    copied.push(dest)
  })
  return copied
}

function sameFile(left, right) {
  try {
    const a = fs.statSync(left)
    const b = fs.statSync(right)
    return a.dev === b.dev && a.ino === b.ino
  } catch {
    return false
  }
}

function linkOrCopy(source, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  if (path.resolve(source) === path.resolve(dest)) return dest
  if (fs.existsSync(dest)) {
    if (sameFile(source, dest)) return dest
    fs.rmSync(dest, { force: true })
  }
  try { fs.linkSync(source, dest) } catch { fs.copyFileSync(source, dest) }
  return dest
}

function posterFolderName(dir) {
  const pack = readPack(dir)
  if (pack && pack.folder) return safeFolder(pack.folder)
  try {
    const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
    if (record && record.name) return safeFolder(record.name)
  } catch { /* 还没有记下名字 */ }
  return "产品图"
}

function packHasContent(dir) {
  if (!dir || !fs.existsSync(dir)) return false
  try {
    if (!fs.statSync(dir).isDirectory()) return false
  } catch {
    return false
  }
  if (fs.existsSync(path.join(dir, "主视频.mp4"))) return true
  return ["主图", "详情图", "产品图"].some((name) => {
    const sub = path.join(dir, name)
    try { return fs.existsSync(sub) && fs.statSync(sub).isDirectory() } catch { return false }
  })
}

function posterPackRoot(dir) {
  if (!dir) return ""
  const base = path.resolve(dir)
  const pack = readPack(dir)
  let folder = base
  if (pack && pack.folder) {
    const recorded = path.resolve(dir, pack.folder)
    if ((recorded === base || recorded.startsWith(base + path.sep)) && fs.existsSync(recorded)) folder = recorded
  } else {
    const named = path.resolve(dir, posterFolderName(dir))
    if (named.startsWith(base + path.sep) && fs.existsSync(named)) folder = named
  }
  if (packHasContent(folder)) return folder
  let nested = []
  try {
    nested = fs.readdirSync(folder)
      .filter((name) => name && !name.startsWith("."))
      .map((name) => path.join(folder, name))
      .filter((item) => {
        try { return fs.statSync(item).isDirectory() && packHasContent(item) } catch { return false }
      })
  } catch {
    nested = []
  }
  if (nested.length === 1) return nested[0]
  if (nested.length > 1) {
    nested.sort((left, right) => packContentScore(right) - packContentScore(left))
    return nested[0]
  }
  return folder
}

function packContentScore(dir) {
  let score = fs.existsSync(path.join(dir, "主视频.mp4")) ? 1 : 0
  for (const name of ["主图", "详情图", "产品图"]) {
    const sub = path.join(dir, name)
    try {
      if (fs.existsSync(sub) && fs.statSync(sub).isDirectory()) score += fs.readdirSync(sub).filter((file) => file && !file.startsWith(".")).length
    } catch { /* 这一层读不到就跳过 */ }
  }
  return score
}

function posterMainVideoPath(dir) {
  return path.join(posterPackRoot(dir) || path.join(dir, posterFolderName(dir)), "主视频.mp4")
}

function dropPosterFilmCopy(dir, file) {
  const filmsDir = path.resolve(dir, "films")
  const video = path.resolve(String(file || ""))
  if (video !== filmsDir && !video.startsWith(filmsDir + path.sep)) return
  if (!fs.existsSync(posterMainVideoPath(dir))) return
  fs.rmSync(video, { force: true })
  try {
    if (fs.existsSync(filmsDir) && !fs.readdirSync(filmsDir).length) fs.rmdirSync(filmsDir)
  } catch { /* 里面还有别的片子就留着 */ }
}

function placePosterMainVideo(dir, source) {
  if (!dir || !source || !fs.existsSync(source)) return ""
  let stat
  try { stat = fs.statSync(source) } catch { return "" }
  if (!stat.isFile()) return ""
  const dest = linkOrCopy(source, posterMainVideoPath(dir))
  dropPosterFilmCopy(dir, source)
  return dest
}

function posterTempDir() {
  const dirs = []
  try { dirs.push(path.join(app.getPath("userData"), "tmp")) } catch { /* app 还没就绪 */ }
  try { dirs.push(app.getPath("temp")) } catch { /* 同上 */ }
  dirs.push(os.tmpdir())
  for (const dir of dirs) {
    if (!dir) continue
    try {
      fs.mkdirSync(dir, { recursive: true })
      const probe = path.join(dir, `.pianxi-write-${process.pid}`)
      fs.writeFileSync(probe, "1")
      fs.rmSync(probe, { force: true })
      return dir
    } catch { /* 这个临时目录写不进去，换下一个 */ }
  }
  return os.tmpdir()
}

function heldPosterVideo(board, dir, doomed) {
  const task = board && board.videoTaskId ? readTasks().find((item) => item.id === board.videoTaskId) : null
  const candidates = []
  if (task && task.video) candidates.push(task.video)
  if (task && task.plain) candidates.push(task.plain)
  candidates.push(posterMainVideoPath(dir))
  candidates.push(path.join(dir, "主视频.mp4"))
  for (const file of candidates) {
    let abs
    try {
      if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) continue
      abs = path.resolve(file)
    } catch { continue }
    const inside = (doomed || []).some((root) => {
      const base = path.resolve(root)
      return abs === base || abs.startsWith(base + path.sep)
    })
    if (!inside) return { file: abs, temporary: false }
    try {
      const temp = path.join(posterTempDir(), `pianxi-poster-video-${Date.now()}.mp4`)
      fs.copyFileSync(abs, temp)
      return { file: temp, temporary: true }
    } catch {
      // 这个源在即将清掉的目录里，又拷不出来，换下一个候选。
    }
  }
  return null
}

function posterMaterialShots(board) {
  const shots = []
  const seen = new Set()
  const push = (file, title) => {
    if (!file || seen.has(file)) return
    seen.add(file)
    shots.push({ file, title: title || "素材" })
  }
  for (const slot of board.mains || []) {
    push(fileInside(posterRoot(), slot && slot.path), (slot && slot.title) || "主图")
  }
  for (const rel of board.sources || []) {
    push(fileInside(posterRoot(), rel), "产品图")
  }
  for (const slot of board.details || []) {
    push(fileInside(posterRoot(), slot && slot.path), (slot && slot.title) || "详情图")
  }
  return shots.slice(0, 12)
}

function copyMaterialShots(dir, shots) {
  const refs = path.join(dir, "refs")
  fs.mkdirSync(refs, { recursive: true })
  const stamp = Date.now().toString(36)
  const images = []
  shots.forEach((shot, index) => {
    const ext = path.extname(shot.file) || ".png"
    const label = safeFolder(shot.title || `素材${index + 1}`)
    const dest = path.join(refs, `carry-${stamp}-${String(index + 1).padStart(2, "0")}-${label}${ext}`)
    fs.copyFileSync(shot.file, dest)
    allowSource(dest)
    const image = presentImage(dir, path.relative(dir, dest).split(path.sep).join("/"))
    if (image) images.push(image)
  })
  return images
}

function readCarry(dir) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(dir, "poster-carry.json"), "utf8"))
    return data && typeof data === "object" ? data : null
  } catch {
    return null
  }
}

function segmentsUntouched(segments, carry) {
  const list = Array.isArray(segments) ? segments : []
  const scripts = list.map((item) => String(item && item.script || "").trim())
  const stories = list.map((item) => String(item && item.story || "").trim())
  if (!carry) return scripts.every((line) => !line) && stories.every((line) => !line)
  const carriedScripts = (Array.isArray(carry.lines) ? carry.lines : []).map((line) => String(line || "").trim())
  const carriedStories = (Array.isArray(carry.stories) ? carry.stories : []).map((line) => String(line || "").trim())
  return scripts.join("\n") === carriedScripts.join("\n") && stories.join("\n") === carriedStories.join("\n")
}

function spokenForPoster(board) {
  const task = board.videoTaskId ? readTasks().find((item) => item.id === board.videoTaskId) : null
  const lines = posterFilmLines(task, board).map((line) => String(line || "").trim()).filter(Boolean).slice(0, 80)
  return { task, lines }
}

function storyForPoster(task, productName, lines) {
  const prompt = String(task && task.prompt || "")
  const names = new Map()
  for (const match of prompt.matchAll(/@图像(\d+)[\s\S]{0,120}?「([^」]+)」/g)) {
    if (!names.has(match[1])) names.set(match[1], match[2])
  }
  const found = prompt.match(/画面与故事[：:]\s*([^\n]+)/)
  let body = found ? found[1].replace(/\s+/g, " ").trim() : ""
  if (body) {
    body = body.replace(/@图像(\d+)/g, (all, index) => {
      const name = names.get(index)
      return name ? `@${name}` : `@${productName}`
    })
    return body.slice(0, 800)
  }
  if (!lines.length) return ""
  return `人拿着「${productName}」对着镜头介绍。产品按 @${productName} 的素材来，不要换成别的商品。`.slice(0, 800)
}

function findPosterScript(title, skipId) {
  const root = jobsRoot()
  if (!root || !fs.existsSync(root)) return ""
  const names = fs.readdirSync(root, { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map((item) => item.name)
    .filter((name) => name !== skipId)
    .sort()
    .reverse()
  for (const id of names) {
    const dir = path.join(root, id)
    try {
      const record = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"))
      if (!record.blank || record.poster) continue
      if (String(record.name || "").trim() !== title) continue
      const script = JSON.parse(fs.readFileSync(path.join(dir, "script.json"), "utf8"))
      const products = Array.isArray(script.products) ? script.products : []
      if (products.some((item) => item && item.id === "product-poster-1")) return id
    } catch { /* 这条不是从产品图带过去的 */ }
  }
  return ""
}

function rememberScriptJob(jobId) {
  const board = readBoard()
  board.scriptJobId = String(jobId || "")
  patchCurrentVersion(board)
  writeBoard(board)
}

function resumePosterScript() {
  const board = readBoard()
  const mains = Array.isArray(board.mains) ? board.mains : []
  if (!mains.length) throw new Error("还没有主图。先生成主图，再继续编辑。")
  const title = posterTitle(board)
  const shots = posterMaterialShots(board)
  if (!shots.length) throw new Error("主图没有带过去。可以再试一次。")
  let jobId = resolveJob(board.scriptJobId) ? String(board.scriptJobId) : ""
  if (!jobId) jobId = findPosterScript(title, board.projectId)
  let dir = jobId ? resolveJob(jobId) : ""
  if (!dir) {
    const job = createBlankJob(title)
    jobId = job.id
    dir = resolveJob(jobId)
  }
  if (!dir) throw new Error("短视频项目没有建起来。可以再试一次。")
  const images = copyMaterialShots(dir, shots)
  if (!images.length) throw new Error("素材没有带过去。可以再试一次。")
  const coverSource = fileInside(dir, images[0].path)
  if (coverSource) {
    const frames = path.join(dir, "frames")
    fs.mkdirSync(frames, { recursive: true })
    const cover = path.join(frames, "cover.png")
    fs.copyFileSync(coverSource, cover)
    allowSource(cover)
    const recordFile = path.join(dir, "result.json")
    const record = JSON.parse(fs.readFileSync(recordFile, "utf8"))
    record.name = title
    record.frames = [{ at: 0, path: cover }]
    fs.writeFileSync(recordFile, JSON.stringify(record, null, 2))
  } else {
    renameJob(jobId, title)
  }
  let existing = {}
  try { existing = JSON.parse(fs.readFileSync(path.join(dir, "script.json"), "utf8")) } catch { existing = {} }
  const productName = String(board.name || "").trim().slice(0, 80) || title
  const brief = String(board.brief || "").trim().slice(0, 800)
  const previousProduct = (Array.isArray(existing.products) ? existing.products : []).find((item) => item && item.id === "product-poster-1")
  const others = (Array.isArray(existing.products) ? existing.products : []).filter((item) => item && item.id !== "product-poster-1")
  const { task, lines } = spokenForPoster(board)
  const story = storyForPoster(task, productName, lines)
  const carried = lines.length
    ? lines.map((line, index) => ({
      id: `seg-poster-${index}`,
      start: 0,
      end: null,
      script: line.slice(0, 2000),
      story: index === 0 ? story : "",
      visual: "",
      images: [],
    }))
    : []
  const keepSpoken = !segmentsUntouched(existing.segments, readCarry(dir))
  const segments = keepSpoken
    ? (Array.isArray(existing.segments) ? existing.segments : [])
    : (carried.length ? carried : [{ id: "seg-0-0", start: 0, end: null, script: "", story: story, visual: "", images: [] }])
  if (!keepSpoken) {
    fs.writeFileSync(path.join(dir, "poster-carry.json"), JSON.stringify({
      lines: segments.map((item) => String(item.script || "").trim()),
      stories: segments.map((item) => String(item.story || "").trim()),
    }, null, 2))
  }
  const saved = saveScript(jobId, {
    characters: Array.isArray(existing.characters) ? existing.characters : [],
    scenes: Array.isArray(existing.scenes) ? existing.scenes : [],
    products: [{
      id: "product-poster-1",
      name: productName,
      note: brief || String(previousProduct && previousProduct.note || "").trim().slice(0, 800),
      ratio: "1:1",
      image: images[0].path,
      images: images.map((item) => item.path),
    }, ...others],
    segments,
  }, { commit: true, title: "从产品图继续编辑" })
  rememberScriptJob(saved.id)
  return saved
}

function createPosterScript() {
  const board = readBoard()
  const mains = Array.isArray(board.mains) ? board.mains : []
  if (!mains.length) throw new Error("还没有主图。先生成主图，再去创作短视频。")
  const title = posterTitle(board)
  const job = createBlankJob(title)
  const dir = resolveJob(job.id)
  if (!dir) throw new Error("短视频项目没有建起来。可以再试一次。")
  const refs = path.join(dir, "refs")
  fs.mkdirSync(refs, { recursive: true })
  const images = []
  mains.forEach((slot, index) => {
    const file = fileInside(posterRoot(), slot && slot.path)
    if (!file) return
    const ext = path.extname(file) || ".png"
    const label = safeFolder((slot && (slot.title || slot.id)) || `主图${index + 1}`)
    const dest = path.join(refs, `main-${String(index + 1).padStart(2, "0")}-${label}${ext}`)
    fs.copyFileSync(file, dest)
    allowSource(dest)
    const image = presentImage(dir, path.relative(dir, dest).split(path.sep).join("/"))
    if (image) images.push(image)
  })
  if (!images.length) throw new Error("主图没有带过去。可以再试一次。")
  const coverSource = fileInside(dir, images[0].path)
  if (coverSource) {
    const frames = path.join(dir, "frames")
    fs.mkdirSync(frames, { recursive: true })
    const cover = path.join(frames, "cover.png")
    fs.copyFileSync(coverSource, cover)
    allowSource(cover)
    const recordFile = path.join(dir, "result.json")
    const record = JSON.parse(fs.readFileSync(recordFile, "utf8"))
    record.name = title
    record.frames = [{ at: 0, path: cover }]
    fs.writeFileSync(recordFile, JSON.stringify(record, null, 2))
  }
  const productName = String(board.name || "").trim().slice(0, 80) || title
  return saveScript(job.id, {
    characters: [],
    scenes: [],
    products: [{
      id: "product-poster-1",
      name: productName,
      note: String(board.brief || "").trim().slice(0, 800),
      ratio: "1:1",
      image: images[0].path,
      images: images.map((item) => item.path),
    }],
    segments: [{ id: "seg-0-0", start: 0, end: null, script: "", story: "", visual: "", images: [] }],
  }, { commit: true, title: "从产品图带入主图" })
}

function savePosterPack() {
  const board = readBoard()
  if (!(board.mains || []).length && !(board.details || []).length) {
    throw new Error("还没有生成好的图。先点 AI 生成。")
  }
  const title = posterTitle(board)
  if (!board.projectId || !resolveJob(board.projectId)) ensurePosterProject(board)
  else renameJob(board.projectId, title)
  const dir = resolveJob(board.projectId)
  if (!dir) throw new Error("项目没有建起来。可以再保存一次。")
  const previous = readPack(dir)
  const place = packLocation(dir, title)
  const doomed = []
  if (previous && previous.folder) {
    const old = path.resolve(dir, previous.folder)
    const base = path.resolve(dir)
    if (old.startsWith(base + path.sep)) doomed.push(old)
  }
  doomed.push(place.root)
  const held = heldPosterVideo(board, dir, doomed)
  for (const old of doomed) {
    if (fs.existsSync(old)) fs.rmSync(old, { recursive: true, force: true })
  }
  const mains = copyShots(path.join(place.root, "主图"), board.mains)
  const details = copyShots(path.join(place.root, "详情图"), board.details)
  const sources = (board.sources || []).length ? copyShots(path.join(place.root, "产品图"), board.sources) : []
  if (!mains.length && !details.length) throw new Error("这些图没有存下来。可以再试一次。")
  if (String(board.speech || "").trim()) fs.writeFileSync(path.join(place.root, "口播.txt"), String(board.speech).trim(), "utf8")
  let videoSaved = false
  if (held && held.file) {
    try {
      const dest = linkOrCopy(held.file, path.join(place.root, "主视频.mp4"))
      videoSaved = Boolean(dest && fs.existsSync(dest))
      if (board.videoTaskId && videoSaved) updateFilmTask(board.videoTaskId, { video: dest })
    } catch {
      videoSaved = false
    } finally {
      if (held.temporary) fs.rmSync(held.file, { force: true })
    }
  }
  const recordFile = path.join(dir, "result.json")
  const record = JSON.parse(fs.readFileSync(recordFile, "utf8"))
  record.poster = true
  record.name = title
  record.frames = [{ at: 0, path: mains[0] || details[0] }]
  fs.writeFileSync(recordFile, JSON.stringify(record, null, 2))
  fs.writeFileSync(path.join(dir, "poster-pack.json"), JSON.stringify({
    name: title,
    folder: place.folder,
    at: new Date().toISOString(),
    mains: mains.length,
    details: details.length,
    sources: sources.length,
    video: videoSaved,
  }, null, 2))
  board.savedAt = new Date().toISOString()
  return presentBoard(writeBoard(board))
}

function posterPackDir(id) {
  const dir = resolveJob(id || readBoard().projectId)
  if (!dir) return ""
  return posterPackRoot(dir) || dir
}

async function submitFilm(board, mainIds) {
  if (!board.projectId || !resolveJob(board.projectId)) ensurePosterProject(board)
  const jobDir = path.join(jobsRoot(), board.projectId)
  const folder = path.join(jobDir, "refs")
  fs.mkdirSync(folder, { recursive: true })
  const shots = videoShots(board, mainIds)
  if (!shots.length) throw new Error("先选几张主图当视频参考。")
  const refs = []
  const stamp = Date.now().toString(36)
  shots.forEach((shot, index) => {
    const source = fileInside(posterRoot(), shot.path)
    if (!source) return
    const name = `poster-${stamp}-${index}${path.extname(source) || ".png"}`
    fs.copyFileSync(source, path.join(folder, name))
    refs.push({
      type: "job",
      path: `refs/${name}`,
      label: shot.title || "主图",
      detail: "主图",
    })
  })
  if (!refs.length) throw new Error("选中的主图还没有准备好。")
  const usable = shots.filter((shot) => fileInside(posterRoot(), shot.path))
  // 重新提交前清掉旧任务，避免失败后进度一直挂着。
  board.videoTaskId = ""
  board.videoJobId = board.projectId
  writeBoard(board)
  let film
  try {
    film = await generateFilm(board.projectId, {
      prompt: filmPrompt(board, board.speech, usable),
      refs,
      ratio: "1:1",
      duration: 15,
      resolution: "720p",
      name: board.name || "产品图",
      version: "带货口播 15秒",
      wait: false,
    })
  } catch (error) {
    board.videoTaskId = ""
    writeBoard(board)
    throw error
  }
  board.videoJobId = board.projectId
  board.videoTaskId = film && film.id ? film.id : ""
  writeBoard(board)
}

let generateLock = null
const generateListeners = []

async function generatePoster(onStatus, options) {
  if (rewriteLock) throw new Error("正在改单张图，等改完再整轮生成。")
  if (typeof onStatus === "function") generateListeners.push(onStatus)
  if (generateLock) return generateLock
  generateLock = runGeneratePoster(options)
    .finally(() => {
      generateLock = null
      generateListeners.length = 0
    })
  return generateLock
}

function tellGenerate(status) {
  for (const listener of generateListeners.slice()) {
    try { listener(status) } catch { /* 某一页挂了不影响生成 */ }
  }
}

function stopPosterRun(extra) {
  try {
    const board = readBoard()
    const patch = extra && typeof extra === "object" ? extra : {}
    if (board.run && board.run.active) board.run = normalizeRun({ ...board.run, active: false, withVideo: board.run.withVideo })
    Object.assign(board, patch)
    writeBoard(board)
  } catch { /* 停不住也不挡报错 */ }
}

function posterPictureBatch(options) {
  const asked = options && (
    Object.prototype.hasOwnProperty.call(options, "mainCount")
    || Object.prototype.hasOwnProperty.call(options, "detailCount")
  )
  if (!asked) return { mains: MAINS, details: DETAILS }
  const take = (value, list) => {
    const count = Math.floor(Number(value))
    const size = Number.isFinite(count) ? Math.max(0, Math.min(list.length, count)) : 0
    return list.slice(0, size)
  }
  return {
    mains: take(options.mainCount, MAINS),
    details: take(options.detailCount, DETAILS),
  }
}

async function runGeneratePoster(options) {
  try {
    return await runGeneratePosterBody(options)
  } catch (error) {
    stopPosterRun()
    throw error
  }
}

async function runGeneratePosterBody(options) {
  const board = readBoard()
  const fresh = Boolean(options && options.fresh)
  const resume = Boolean(options && options.resume) || Boolean(board.run && board.run.active)
  // 非强制重做时，已有且文件还在的槽位直接跳过，不再发给模型。
  const skipReady = !fresh
  const withVideo = Boolean(options && Object.prototype.hasOwnProperty.call(options, "video")
    ? options.video
    : (board.run && board.run.withVideo))
  const quality = posterQuality(options && Object.prototype.hasOwnProperty.call(options, "quality")
    ? options.quality
    : (board.quality || (board.run && board.run.quality) || "2K"))
  board.quality = quality
  const askedUnits = options && Object.prototype.hasOwnProperty.call(options, "units")
    ? options.units
    : board.units
  if (askedUnits != null && askedUnits !== "") board.units = posterUnits(askedUnits)
  else board.units = posterUnits(board.units || 1)
  if (options && Object.prototype.hasOwnProperty.call(options, "trade")) {
    board.trade = String(options.trade || "").trim()
  }
  if (options && Object.prototype.hasOwnProperty.call(options, "look")) {
    board.look = String(options.look || "").trim()
  }
  if (options && Object.prototype.hasOwnProperty.call(options, "tradeNote")) {
    board.tradeNote = clipNote(options.tradeNote, 40)
  }
  if (options && Object.prototype.hasOwnProperty.call(options, "lookNote")) {
    board.lookNote = clipNote(options.lookNote, 80)
  }
  const pickedStyle = directionOf(board)
  board.trade = pickedStyle.trade.id || ""
  board.look = pickedStyle.style.id || ""
  const mainSize = posterMainSize(quality)
  const detailSize = posterDetailSize(quality)
  const videoRefs = (Array.isArray(options && options.videoRefs) ? options.videoRefs : [])
    .map((id) => String(id || "").trim())
    .filter(Boolean)
    .slice(0, 4)
  if (options && Object.prototype.hasOwnProperty.call(options, "lock")) {
    const incoming = options.lock || {}
    const pathsOf = (list) => (Array.isArray(list) ? list : [])
      .map((item) => (item && typeof item === "object" ? item.path : item))
      .map((item) => String(item || "").trim())
      .filter(Boolean)
    board.lock = normalizeLock({
      product: pathsOf(incoming.product),
      pot: pathsOf(incoming.pot),
    })
  }
  if (!String(board.name || "").trim() && !(board.sources || []).length) {
    throw new Error("先写上产品名称，或先上传一张产品图。")
  }
  const tell = (status) => tellGenerate(status)
  const willRead = Boolean(String(board.brief || "").trim() || (board.files || []).length)
  const pictureBatch = posterPictureBatch(options)
  const detailsReady = DETAILS.every((spec) => slotReady(board, "details", spec.id))
  const picturesReady = MAINS.every((spec) => slotReady(board, "mains", spec.id)) && detailsReady
  const videoOnly = withVideo && picturesReady && !fresh
  const sealOpt = options && options.seal && typeof options.seal === "object" ? options.seal : null
  const wantSeal = Boolean(sealOpt && sealOpt.on) && !videoOnly
  const sealName = String(sealOpt && sealOpt.name || "").trim().slice(0, 20)
  if (wantSeal && !sealName) throw new Error("先写上防盗卡名称。")
  const needSealPaint = wantSeal && !(
    board.seal
    && board.seal.name === sealName
    && fileInside(posterRoot(), board.seal.path)
  )
  const needSeed = !(board.sources || []).length
  const needSpeech = withVideo && !String(board.speech || "").trim()
  const filmId = String(board.videoTaskId || "").trim()
  let filmDead = !filmId
  if (filmId) {
    try {
      const task = readTasks().find((item) => item.id === filmId)
      filmDead = !task || ["failed", "expired", "cancelled"].includes(task.status)
    } catch { filmDead = true }
  }
  // videoOnly / 选了参考图 / 没有任务 / 上次失败：都要重新提交，才能再次生成。
  const needFilm = withVideo && (videoOnly || fresh || videoRefs.length > 0 || filmDead)
  if (!videoOnly && !pictureBatch.mains.length && !pictureBatch.details.length) {
    throw new Error("至少生成一张主图或详情图。两边都不填，就按原来的张数生成。")
  }
  const steps = videoOnly
    ? (willRead ? 1 : 0) + Math.max(1, (needSpeech ? 1 : 0) + (needFilm ? 1 : 0))
    : (willRead ? 1 : 0) + (needSeed ? 1 : 0) + (needSealPaint ? 1 : 0) + pictureBatch.mains.length + pictureBatch.details.length + (withVideo ? ((needSpeech ? 1 : 0) + (needFilm ? 1 : 0)) : 0)
  let done = 0
  let photoIndex = 0
  let painted = 0
  const step = (label, ready) => {
    done += 1
    tell({ label, done, total: Math.max(steps, done), ready: ready || null })
  }
  const nextPhoto = () => referenceFile(board, photoIndex++)
  ensurePosterProject(board)
  let personSlots
  let nameSlots
  if (fresh || !board.run || !(board.run.personIds || []).length) {
    personSlots = pickPersonSlots([...pictureBatch.mains, ...pictureBatch.details])
    nameSlots = pickNameSlots(pictureBatch.details)
  } else {
    personSlots = new Set(board.run.personIds || [])
    nameSlots = new Set(board.run.nameIds || [])
    if (!personSlots.size) personSlots = pickPersonSlots([...pictureBatch.mains, ...pictureBatch.details])
    if (!nameSlots.size) nameSlots = pickNameSlots(pictureBatch.details)
  }
  board.run = {
    active: true,
    withVideo,
    quality,
    personIds: [...personSlots],
    nameIds: [...nameSlots],
    at: (board.run && board.run.at) || new Date().toISOString(),
  }
  writeBoard(board)
  if (willRead) {
    tell({ label: "正在看补充资料。", done, total: steps })
    board.facts = await analyzeMaterials(board)
    step("补充资料看完了。")
  }
  if (videoOnly) {
    if (needSpeech) {
      tell({ label: "正在写口播稿。", done, total: steps })
      board.speech = await writeSpeech(board)
      writeBoard(board)
      step("口播稿好了。")
    }
    if (needFilm) {
      tell({ label: "正在按选中的主图提交带货视频。", done, total: steps })
      await submitFilm(board, videoRefs)
      step("口播视频已提交。")
    } else if (!needSpeech) {
      step("口播视频已在生成。")
    }
    patchCurrentVersion(board)
    board.run = normalizeRun({ ...board.run, active: false })
    return presentBoard(writeBoard(board))
  }
  if (!board.sources.length) {
    tell({ label: "先按产品名称画一张产品图。", done, total: steps })
    const made = await paintSlot(board, "sources", {
      id: "seed",
      title: "产品图",
      angle: "正面平视",
      line: "正方形产品照片。纯白背景，商品居中、完整、清楚。",
      place: "这张不要场景，不要人物。",
      plain: true,
    }, "", mainSize, "生成产品图")
    board.sources = [made.path]
    painted += 1
    writeBoard(board)
    step("产品图好了。", { group: "sources", item: made })
  }
  let useSeal = false
  if (wantSeal) {
    if (needSealPaint) {
      tell({ label: `正在做防盗卡「${sealName}」。`, done, total: steps })
      await ensureSealCard(board, sealName, posterMainSize("1K"))
      step(`防盗卡「${sealName}」好了。`)
    } else {
      board.seal = normalizeSeal({ name: sealName, path: board.seal.path })
      writeBoard(board)
    }
    useSeal = Boolean(normalizeSeal(board.seal))
  }
  for (const spec of pictureBatch.mains) {
    if (skipReady && slotReady(board, "mains", spec.id)) {
      const made = readySlot(board, "mains", spec.id)
      step(`主图「${spec.title}」已有。`, made ? { group: "mains", item: made } : null)
      continue
    }
    tell({ label: `正在做主图「${spec.title}」。`, done, total: steps })
    const made = await paintSlot(board, "mains", spec, nextPhoto(), mainSize, "生成主图", {
      withPerson: personSlots.has(spec.id),
      withSeal: useSeal,
    })
    painted += 1
    step(`主图「${spec.title}」好了。`, { group: "mains", item: made })
  }
  for (const spec of pictureBatch.details) {
    if (skipReady && slotReady(board, "details", spec.id)) {
      const made = readySlot(board, "details", spec.id)
      step(`详情图「${spec.title}」已有。`, made ? { group: "details", item: made } : null)
      continue
    }
    tell({ label: `正在做详情图「${spec.title}」。`, done, total: steps })
    const made = await paintSlot(board, "details", spec, nextPhoto(), detailSize, "生成详情图", {
      detailPage: true,
      nameOn: nameSlots.has(spec.id),
      withPerson: personSlots.has(spec.id),
      withSeal: useSeal,
    })
    painted += 1
    step(`详情图「${spec.title}」好了。`, { group: "details", item: made })
  }
  ensurePosterProject(board)
  if (withVideo) {
    if (!String(board.speech || "").trim()) {
      tell({ label: "正在写口播稿。", done, total: steps })
      board.speech = await writeSpeech(board)
      writeBoard(board)
      step("口播稿好了。")
    }
    if (needFilm) {
      tell({ label: "正在按主图提交口播视频。", done, total: steps })
      await submitFilm(board, videoRefs)
      step("口播视频已提交。")
    }
  }
  if (fresh || painted > 0 || !(board.versions || []).length) recordPosterVersion(board)
  board.run = normalizeRun({ ...board.run, active: false, withVideo, quality })
  return presentBoard(writeBoard(board))
}

function settlePosterFilm(task, dir) {
  if (!task) return task
  // 原片只停在校对；只有印好字幕的成片，才放进项目主视频。
  if (task.status === "succeeded" && task.video && fs.existsSync(task.video) && dir) {
    const dest = placePosterMainVideo(dir, task.video)
    if (dest && path.resolve(dest) !== path.resolve(task.video)) {
      return updateFilmTask(task.id, { video: dest }) || task
    }
  }
  return task
}

function mediaLink(file) {
  if (!file) return ""
  if (typeof file === "string" && file.startsWith("pianxi://")) return file
  try {
    if (fs.existsSync(file)) return frameUrl(file)
  } catch { /* 路径坏了就当没有 */ }
  return ""
}

function posterFilmLines(task, board) {
  if (Array.isArray(task && task.lines) && task.lines.length) {
    return task.lines.map((line) => String(line || "").trim()).filter(Boolean)
  }
  const fromPrompt = speechLines(task && task.prompt)
  if (fromPrompt.length) return fromPrompt
  const speech = String(board && board.speech || "").trim()
  return speech ? [speech] : []
}

async function posterVideo() {
  const board = readBoard()
  if (!board.videoTaskId) return null
  try { await refreshFilmTasks() } catch { /* 用本机记下的进度 */ }
  let task = readTasks().find((item) => item.id === board.videoTaskId)
  if (!task) {
    return {
      id: board.videoTaskId,
      label: "正在生成",
      status: "running",
      videoUrl: "",
      plainUrl: "",
      lines: posterFilmLines(null, board),
      look: "spoken",
    }
  }
  const dir = resolveJob(board.projectId || task.jobId)
  if (task.status === "failed" || task.status === "expired" || task.status === "cancelled") {
    stopPosterRun()
    return {
      id: task.id,
      label: task.label || "口播视频没有生成。可以换几张主图再试。",
      status: task.status,
      videoUrl: "",
      plainUrl: "",
      lines: posterFilmLines(task, board),
      look: task.look || "spoken",
    }
  }
  task = settlePosterFilm(task, dir) || task
  task = readTasks().find((item) => item.id === board.videoTaskId) || task
  const burned = Boolean(task.video && fs.existsSync(task.video) && (task.status === "succeeded" || task.phase === "done"))
  if (burned && dir) {
    const dest = placePosterMainVideo(dir, task.video)
    if (dest && path.resolve(dest) !== path.resolve(task.video)) {
      task = updateFilmTask(task.id, { video: dest }) || task
    }
  }
  return {
    id: task.id,
    label: task.label || "",
    status: task.status || "",
    videoUrl: burned ? mediaLink(task.video) : "",
    plainUrl: mediaLink(task.plain),
    lines: posterFilmLines(task, board),
    look: task.look || "spoken",
  }
}

module.exports = {
  presentBoard,
  openPosterProject,
  beginPoster,
  savePoster,
  importPosters,
  importPosterPaste,
  importPosterFiles,
  importLockImages,
  saveLockCrop,
  dropLockImage,
  dropPoster,
  dropPosterSlot,
  dropPosterFile,
  generatePoster,
  rewritePosterSlot,
  restorePosterEdit,
  dropPosterEdit,
  addPosterDetail,
  savePosterPack,
  createPosterScript,
  resumePosterScript,
  selectPosterVersion,
  posterPackDir,
  posterVideo,
  posterMainVideoPath,
  placePosterMainVideo,
  dropPosterFilmCopy,
  readBoard,
  writeBoard,
}

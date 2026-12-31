// 生成原创模拟「十选五」题库：10 组 / 50 空，输出到 src/data/eng_sim_banked_cloze.json。
// 这些题目显式标记 simulated:true，year=0，不计入历年真题/年均占分统计，不进整卷模考与每日好题。
// 运行：node scripts/gen_sim_banked_cloze.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 每组：chinese 中文原文；english 含 [51]–[55] 空位；options 10 个 A–J；answers 5 个字母。
const GROUPS = [
  {
    title: '春节',
    chinese: '春节是中国最重要的传统节日。家家户户提前打扫房屋，贴上红色春联。除夕夜家人团聚吃年夜饭，孩子们收到压岁钱。人们走亲访友，互道新年祝福。红色象征喜庆与好运。',
    english:
      "The Spring Festival is the most important traditional [51] in China. Families clean their houses [52] and put up red couplets. On New Year's Eve, family members [53] for a reunion dinner, and children receive lucky money. People visit relatives and friends to [54] their best wishes. Red [55] happiness and good luck.",
    options: [
      ['A', 'celebrate'],
      ['B', 'festival'],
      ['C', 'tradition'],
      ['D', 'gather'],
      ['E', 'represents'],
      ['F', 'exchange'],
      ['G', 'carefully'],
      ['H', 'decoration'],
      ['I', 'forget'],
      ['J', 'unlucky'],
    ],
    answers: ['B', 'G', 'D', 'F', 'E'],
    traps: {
      51: '空格前有 traditional（形容词），需填单数名词；“最……的传统节日之一”类结构里 festival（节日）贴合春节语境。',
      52: '空格修饰动词 clean，需填副词；carefully（仔细地）对应“提前打扫、认真收拾”。',
      53: '句子缺谓语动词，主语 family members 为复数，需填动词原形；gather（聚集、团聚）搭配 for a reunion dinner。',
      54: '不定式 to 后接动词原形；exchange wishes（互道祝福）为固定搭配。',
      55: '主语 Red 为单数，句子缺谓语，需填第三人称单数动词；represents（象征）对应中文“象征”。',
    },
  },
  {
    title: '皮影戏',
    chinese: '皮影戏是中国古老的民间艺术，已有上千年历史。艺人在白布后面操纵皮革人偶，灯光把影子投在幕布上。表演者一边唱歌一边讲故事，剧目多来自历史传说。如今这项非遗走进校园，受到年轻人喜爱。',
    english:
      "Shadow puppetry is an [51] Chinese folk art with a history of over a thousand years. Artists [52] leather figures behind a white cloth, and the light casts their [53] on the screen. Performers sing and tell stories, and most plays come from historical [54]. Today this intangible cultural heritage has entered schools and is [55] by young people.",
    options: [
      ['A', 'modern'],
      ['B', 'ancient'],
      ['C', 'shadow'],
      ['D', 'control'],
      ['E', 'puppet'],
      ['F', 'shadows'],
      ['G', 'hidden'],
      ['H', 'legends'],
      ['I', 'forget'],
      ['J', 'loved'],
    ],
    answers: ['B', 'D', 'F', 'H', 'J'],
    traps: {
      51: '空格前有冠词 an，需填元音开头的形容词；ancient（古老的）对应“上千年历史”，与 modern（现代的）相反。',
      52: '句子缺谓语动词，主语 Artists 为复数，需填动词原形；control（操纵）对应“操纵皮革人偶”。',
      53: '空格前有 their（形容词性物主代词），需填名词；灯光投在幕布上的是 shadows（影子，复数）。',
      54: '形容词 historical 后需填名词；legends（传说）对应“历史传说”。',
      55: 'is 后接过去分词构成被动；loved（被喜爱）对应“受到年轻人喜爱”。',
    },
  },
  {
    title: '智能手机',
    chinese: '智能手机改变了人们的日常生活。人们用手机通讯、购物和学习。不过长时间盯着屏幕会伤害眼睛，也减少了面对面交流。专家建议每天适度使用，多参与户外活动。',
    english:
      "Smartphones have [51] people's daily life. People use their phones to communicate, shop and [52]. However, staring at the screen for a long time may [53] their eyes and reduce face-to-face communication. Experts [54] using phones in moderation and [55] more outdoor activities.",
    options: [
      ['A', 'buy'],
      ['B', 'seller'],
      ['C', 'changed'],
      ['D', 'suggest'],
      ['E', 'screen'],
      ['F', 'study'],
      ['G', 'lonely'],
      ['H', 'hurt'],
      ['I', 'seldom'],
      ['J', 'enjoying'],
    ],
    answers: ['C', 'F', 'H', 'D', 'J'],
    traps: {
      51: 'have 后接过去分词构成现在完成时；changed（改变了）对应“改变了日常生活”。',
      52: '与 communicate、shop 并列，需填动词原形；study（学习）与手机用途一致。',
      53: '情态动词 may 后接动词原形；hurt（伤害）对应“伤害眼睛”。',
      54: '句子缺谓语动词，主语 Experts 为复数，需填动词原形；suggest（建议）引出专家建议。',
      55: '与 using 并列，介词 in 后接动名词；enjoying（参与、享受）对应“多参与户外活动”。',
    },
  },
  {
    title: '人工智能',
    chinese: '人工智能正在改变各行各业。AI 能帮助学生查找资料，也能辅助老师批改作业。但学生不能过度依赖 AI，仍需独立思考。未来会使用 AI 的人将更具竞争力。',
    english:
      "Artificial intelligence is changing many [51]. AI can help students [52] information and assist teachers in grading homework. However, students should not [53] on it too much and must keep [54] thinking. People who can [55] AI in the future will be more competitive.",
    options: [
      ['A', 'machine'],
      ['B', 'industries'],
      ['C', 'lazy'],
      ['D', 'find'],
      ['E', 'homework'],
      ['F', 'rely'],
      ['G', 'slowly'],
      ['H', 'independent'],
      ['I', 'forget'],
      ['J', 'use'],
    ],
    answers: ['B', 'D', 'F', 'H', 'J'],
    traps: {
      51: 'many 后需填可数名词复数；industries（行业）对应“各行各业”。',
      52: 'help sb. (to) do sth.，需填动词原形；find（查找）对应“查找资料”。',
      53: '情态动词 should 后接动词原形；rely on（依赖）为固定短语。',
      54: '空格修饰名词 thinking，需填形容词；independent（独立的）对应“独立思考”。',
      55: '情态动词 can 后接动词原形；use（使用）对应“会使用 AI”。',
    },
  },
  {
    title: '阅读与词汇',
    chinese: '阅读是学习语言的有效途径。多读课外书能扩大词汇量，拓宽视野。遇到生词不必立刻查词典，可以先根据上下文猜测。坚持阅读一年，英语水平会明显提高。',
    english:
      "Reading is an [51] way to learn a language. Reading more books after class can [52] your vocabulary and broaden your horizons. When meeting new words, you need not look them up in a dictionary [53]; you may guess the meaning from the context first. If you [54] to read for a year, your English will [55] improve.",
    options: [
      ['A', 'easy'],
      ['B', 'effective'],
      ['C', 'reader'],
      ['D', 'enlarge'],
      ['E', 'narrow'],
      ['F', 'continue'],
      ['G', 'immediately'],
      ['H', 'slowly'],
      ['I', 'forget'],
      ['J', 'greatly'],
    ],
    answers: ['B', 'D', 'G', 'F', 'J'],
    traps: {
      51: '冠词 an 后需填元音开头的形容词；effective（有效的）对应“有效途径”。',
      52: '情态动词 can 后接动词原形；enlarge（扩大）搭配 vocabulary（词汇量）。',
      53: '句子结构完整，空格修饰动词 look up，需填副词；immediately（立刻）对应“不必立刻查词典”。',
      54: '条件句主句为将来时，从句用一般现在时；continue to do（坚持继续做）贴合“坚持阅读”。',
      55: '空格修饰动词 improve，需填副词；greatly（明显地、大大地）对应“明显提高”。',
    },
  },
  {
    title: '健康与运动',
    chinese: '保持健康需要均衡饮食和规律运动。每天锻炼半小时能增强体质、缓解压力。久坐不动容易发胖，还会影响睡眠。运动不必剧烈，快走、慢跑都有益处。',
    english:
      "Keeping healthy [51] a balanced diet and regular exercise. Working out for half an hour every day can [52] your body and reduce stress. Sitting still for long may make you [53] and affect your sleep. Exercise need not be [54]; even a brisk walk or jog is [55].",
    options: [
      ['A', 'avoids'],
      ['B', 'requires'],
      ['C', 'weak'],
      ['D', 'strengthen'],
      ['E', 'rest'],
      ['F', 'fat'],
      ['G', 'health'],
      ['H', 'intense'],
      ['I', 'seldom'],
      ['J', 'beneficial'],
    ],
    answers: ['B', 'D', 'F', 'H', 'J'],
    traps: {
      51: '动名词短语作主语，谓语用第三人称单数；requires（需要）对应“需要均衡饮食和规律运动”。',
      52: '情态动词 can 后接动词原形；strengthen（增强）搭配 your body（增强体质）。',
      53: 'make sb. + 形容词，需填形容词；fat（发胖的）对应“久坐容易发胖”。',
      54: 'be 动词后接形容词作表语；intense（剧烈的）对应“运动不必剧烈”。',
      55: 'be 动词后接形容词作表语；beneficial（有益的）对应“都有益处”。',
    },
  },
  {
    title: '环境保护',
    chinese: '保护环境人人有责。日常生活中可以减少一次性用品，做好垃圾分类。步行或骑车出行能减少碳排放。节约水电也是爱护地球的方式，小行动汇聚成大改变。',
    english:
      "Protecting the environment is everyone's [51]. In daily life, we can use fewer [52] products and sort rubbish. Walking or cycling can [53] carbon emissions. Saving water and electricity is also a way to [54] the earth; small actions [55] into big changes.",
    options: [
      ['A', 'waste'],
      ['B', 'duty'],
      ['C', 'pollution'],
      ['D', 'disposable'],
      ['E', 'reusable'],
      ['F', 'reduce'],
      ['G', 'increase'],
      ['H', 'protect'],
      ['I', 'seldom'],
      ['J', 'gather'],
    ],
    answers: ['B', 'D', 'F', 'H', 'J'],
    traps: {
      51: '所有格 everyone\'s 后需填名词；duty（责任）对应“人人有责”。',
      52: '空格修饰名词 products，需填形容词；disposable（一次性的）对应“一次性用品”。',
      53: '情态动词 can 后接动词原形；reduce（减少）搭配 carbon emissions（碳排放）。',
      54: 'a way to 后接动词原形；protect（保护）对应“爱护地球”。',
      55: '句子缺谓语动词，主语 actions 为复数；gather into（汇聚成）对应“小行动汇聚成大改变”。',
    },
  },
  {
    title: '志愿服务',
    chinese: '志愿服务传递温暖。大学生常利用周末到社区或养老院帮忙。志愿者帮助老人打扫房间、陪伴聊天，也组织义卖筹集善款。付出的同时，他们收获友谊与成长。',
    english:
      "Volunteering [51] warmth to others. College students often [52] their weekends to help in communities or nursing homes. Volunteers help the elderly clean rooms and chat with them, and [53] charity sales to raise money. While giving, they also [54] friendship and [55].",
    options: [
      ['A', 'cold'],
      ['B', 'brings'],
      ['C', 'volunteer'],
      ['D', 'spend'],
      ['E', 'refuse'],
      ['F', 'organize'],
      ['G', 'lonely'],
      ['H', 'gain'],
      ['I', 'seldom'],
      ['J', 'growth'],
    ],
    answers: ['B', 'D', 'F', 'H', 'J'],
    traps: {
      51: '动名词作主语，谓语用第三人称单数；brings（带来）对应“传递温暖”。',
      52: '句子缺谓语动词，主语 students 为复数，需填动词原形；spend time (in) doing 对应“利用周末帮忙”。',
      53: '与 help、chat 并列，需填动词原形；organize（组织）搭配 charity sales（义卖）。',
      54: '句子缺谓语动词，主语 they 为复数，需填动词原形；gain（收获）对应“收获友谊”。',
      55: '与 friendship 并列，需填名词；growth（成长）对应“友谊与成长”。',
    },
  },
  {
    title: '旅游与文化',
    chinese: '旅游能让人了解不同地域的文化。到达一座城市，先逛逛老街和博物馆，能快速认识当地历史。品尝当地美食也是旅行的一部分。旅行中应尊重当地习俗，文明出行。',
    english:
      "Travel allows people to learn about the culture of different [51]. When arriving in a city, walking through old streets and museums can quickly [52] you to its local history. Trying local food is also [53] of the trip. Travelers should [54] local customs and behave [55].",
    options: [
      ['A', 'native'],
      ['B', 'regions'],
      ['C', 'abroad'],
      ['D', 'introduce'],
      ['E', 'tourist'],
      ['F', 'part'],
      ['G', 'forget'],
      ['H', 'respect'],
      ['I', 'impolite'],
      ['J', 'politely'],
    ],
    answers: ['B', 'D', 'F', 'H', 'J'],
    traps: {
      51: '形容词 different 后需填可数名词复数；regions（地域）对应“不同地域”。',
      52: '情态动词 can 后接动词原形；introduce sb. to sth.（使某人了解）对应“认识当地历史”。',
      53: 'part of（……的一部分）为固定搭配；part 对应“旅行的一部分”。',
      54: '情态动词 should 后接动词原形；respect（尊重）搭配 local customs（当地习俗）。',
      55: '空格修饰动词 behave，需填副词；politely（文明地、礼貌地）对应“文明出行”。',
    },
  },
  {
    title: '中国茶文化',
    chinese: '中国茶文化历史悠久。茶叶品种繁多，绿茶、红茶各有风味。泡茶讲究水温与时间，好茶需要慢慢品味。茶具不仅是器具，也承载着礼仪与美感。',
    english:
      "Chinese tea culture has a long [51]. There are many kinds of tea, and green tea and black tea each have their own [52]. Making tea [53] the water temperature and steeping time, and good tea should be [54] slowly. Tea sets are not [55] tools; they also carry manners and beauty.",
    options: [
      ['A', 'short'],
      ['B', 'history'],
      ['C', 'bitter'],
      ['D', 'flavor'],
      ['E', 'tea leaf'],
      ['F', 'requires'],
      ['G', 'quickly'],
      ['H', 'enjoyed'],
      ['I', 'seldom'],
      ['J', 'merely'],
    ],
    answers: ['B', 'D', 'F', 'H', 'J'],
    traps: {
      51: '形容词 long 后需填名词；history（历史）对应“历史悠久”。',
      52: '形容词 own 后需填名词；flavor（风味）对应“各有风味”。',
      53: '动名词 Making tea 作主语，谓语用第三人称单数；requires（讲究、需要）对应“讲究水温与时间”。',
      54: '情态动词被动结构 be + 过去分词；enjoyed（品味、享用）对应“慢慢品味”。',
      55: '空格修饰名词 tools，需填副词；merely（仅仅、只不过）对应“不仅是器具”。',
    },
  },
];

const analysisFor = (g, num) => {
  const ans = g.answers[num - 51];
  const optMap = Object.fromEntries(g.options);
  const correct = optMap[ans];
  const others = g.options.filter(([l]) => l !== ans).map(([l, t]) => `${l}. ${t}`).join('、');
  return [
    `【对应句意】英文短文中 [${num}] 处所在句子对应左侧【中文原文】“${g.chinese}”。`,
    `【选词思路】${g.traps[num]}；锁定答案 ${ans}. ${correct}。`,
    `【选项排雷】其余备选项：${others}，或词性不符、或语义与上下文不符，全部排除。`,
  ].join('\n');
};

const questions = [];
GROUPS.forEach((g, gi) => {
  const idx = String(gi + 1).padStart(2, '0');
  g.answers.forEach((ans, bi) => {
    const num = 51 + bi;
    questions.push({
      id: `eng_sim_banked_cloze_${idx}_q${num}`,
      subject: 'eng',
      year: 0,
      number: num,
      questionType: 'banked_cloze',
      moduleId: 'eng_fast_score',
      moduleName: '翻译选择与十选五',
      roiTier: 'T0',
      score: 3,
      passage: `【中文原文】\n${g.chinese}\n\n【英文选词】\n${g.english}`,
      passageId: `eng_sim_banked_cloze_${idx}`,
      stem: `请根据中文原文与上下文，选择填入英文短文 [${num}] 处的最佳词汇/短语。`,
      options: g.options.map(([l, t]) => `${l}. ${t}`),
      answer: ans,
      analysis: analysisFor(g, num),
      cheatTip: `十选五先判词性再看中文对应义，[${num}] 空按“${g.traps[num].split('；')[0]}”秒选。`,
      hasVerifiedAnswer: true,
      routineId: 'eng_banked_cloze',
      simulated: true,
    });
  });
});

const out = path.join(ROOT, 'src/data/eng_sim_banked_cloze.json');
fs.writeFileSync(out, JSON.stringify(questions, null, 2) + '\n', 'utf-8');
console.log(`written ${questions.length} questions -> ${out}`);

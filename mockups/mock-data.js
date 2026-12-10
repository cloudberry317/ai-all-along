window.MOCK_DATA = {
  zh: {
    siteName: "AI All Along",
    tagline: "每天 5 分鐘，輕鬆跟上 AI 的腳步",
    date: "2026 年 12 月 10 日 星期四",
    readTime: "約 4 分鐘讀完",
    weeklyUpdated: "每週更新・12/07",
    welcomeHint: "第一次來嗎？這裡每天早上整理 3–5 則最重要的 AI 新聞，右邊（或下方）可以隨時看本週模型排行與常用工具介紹。",
    welcomeAction: "知道了",
    nav: {
      home: "首頁",
      brief: "每日精選",
      ranking: "模型排行",
      tools: "工具介紹",
      archive: "封存",
      about: "關於"
    },
    sections: {
      briefTitle: "每日精選",
      briefSub: "今天挑出 4 則值得知道的變化",
      whyLabel: "為什麼重要",
      sourceLink: "原文連結",
      rankingTitle: "模型排行",
      rankingSub: "Arena 綜合表現前 5 名",
      rankingColModel: "模型",
      rankingColScore: "分數",
      rankingColChange: "較上週",
      rankingFull: "查看完整模型排行",
      toolsTitle: "工具介紹",
      toolsSub: "依公司整理模型與實用工具",
      modelsLabel: "模型",
      toolsLabel: "工具",
      rankPrefix: "排行 #",
      toolsFull: "瀏覽全部工具介紹",
      archiveLink: "瀏覽封存",
      aboutLink: "關於本站"
    },
    controls: {
      langLabel: "EN",
      themeAuto: "系統",
      themeLight: "淺色",
      themeDark: "深色",
      themeToggleAria: "切換深淺色模式"
    },
    news: [
      {
        id: "n1",
        source: "Anthropic Blog",
        title: "Anthropic 推出新一代語音對話，聽起來更像真人聊天",
        summary: "Anthropic 更新了 Claude 的語音模式，大幅降低說話時的停頓延遲，並能辨識使用者的語氣變化。現在你可以在通勤或散步時直接用口說整理筆記、練習英文，中途打斷它也能自然接話。這項更新即日起開放免費用戶試用。",
        why: "AI 不再只能靠打字互動，口語對話已經流暢到可以融入日常瑣事。",
        url: "#source-anthropic"
      },
      {
        id: "n2",
        source: "Google Blog",
        title: "Google 將深度研究整合進 Gmail 與雲端文件",
        summary: "Google 宣布 Gemini 的深度研究現在可以直接讀取你授權的 Gmail 信件與雲端文件，自動彙整專案進度或旅遊行程。不需要手動複製貼上零散資料，只要一句指令就能產出重點整理，並標出每一段的資料來源。",
        why: "對一般上班族來說，不用學新操作、在原本的工作畫面裡就能直接省下整理時間。",
        url: "#source-google"
      },
      {
        id: "n3",
        source: "OpenAI News",
        title: "OpenAI 開放免費用戶使用精準的區域圖片編修",
        summary: "OpenAI 讓 ChatGPT 免費版本也能直接框選照片裡的特定區域進行修改，例如移除背景路人或修正海報上的錯字。過去這類細部調整多半需要付費方案或專業修圖軟體，現在用口語描述想改的地方就能完成。",
        why: "日常做簡報、修照片的門檻再次降低，不花錢也能用到實用的視覺輔助。",
        url: "#source-openai"
      },
      {
        id: "n4",
        source: "The Verge",
        title: "歐盟啟用 AI 透明標示指引，要求清楚標註合成影音",
        summary: "歐盟公布新的實作指引，要求主要社群平台與 AI 開發者為 AI 生成的影片和人聲加上明確標記。這套標準讓一般民眾在滑手機時更容易辨別眼前的畫面是真實拍攝還是電腦合成，多數科技公司將在明年第一季前配合上線。",
        why: "隨著 AI 影音越來越逼真，清楚的標示是每個人防範假訊息的基本防線。",
        url: "#source-verge"
      }
    ],
    rankings: [
      { rank: 1, name: "Claude Opus 4.5", company: "Claude（Anthropic）", score: 1418, delta: 1, status: "up" },
      { rank: 2, name: "Gemini 2.5 Pro", company: "Gemini（Google）", score: 1412, delta: -1, status: "down" },
      { rank: 3, name: "GPT-5", company: "ChatGPT（OpenAI）", score: 1405, delta: 0, status: "same" },
      { rank: 4, name: "Claude Sonnet 4.5", company: "Claude（Anthropic）", score: 1389, delta: 2, status: "up" },
      { rank: 5, name: "Gemini 2.5 Flash", company: "Gemini（Google）", score: 1374, delta: null, status: "new" }
    ],
    companies: [
      {
        id: "anthropic",
        name: "Claude（Anthropic）",
        models: [
          { name: "Claude Opus 4.5", rank: 1, desc: "擅長複雜思考、長文寫作與細緻分析的旗艦模型。" },
          { name: "Claude Sonnet 4.5", rank: 4, desc: "速度與品質均衡，日常問答與整理資料的好選擇。" }
        ],
        tools: [
          { name: "Claude Code", desc: "協助寫程式與修改專案的命令列工具，能理解整個資料夾的脈絡。" },
          { name: "Claude Projects", desc: "把相關檔案集中在同一個工作區，讓每次對話都記得背景。" }
        ]
      },
      {
        id: "google",
        name: "Gemini（Google）",
        models: [
          { name: "Gemini 2.5 Pro", rank: 2, desc: "擅長閱讀超長文件、影片與多媒體資料的通用模型。" },
          { name: "Gemini 2.5 Flash", rank: 5, desc: "回應極快的輕量模型，適合快速摘要與日常查詢。" }
        ],
        tools: [
          { name: "Antigravity", desc: "協助規劃、設計與測試網站畫面的開發工具。" },
          { name: "NotebookLM", desc: "上傳 PDF 或網頁後，自動整理筆記並生成雙人對談語音。" }
        ]
      },
      {
        id: "openai",
        name: "ChatGPT（OpenAI）",
        models: [
          { name: "GPT-5", rank: 3, desc: "功能全面的主力模型，能自動依問題難度調整思考深度。" }
        ],
        tools: [
          { name: "ChatGPT Canvas", desc: "左右分割的共同編輯畫面，方便邊對話邊直接修改文字段落。" },
          { name: "Deep Research", desc: "自動上網查閱大量資料，彙整成附有來源的整理報告。" }
        ]
      }
    ]
  },
  en: {
    siteName: "AI All Along",
    tagline: "Keep up with AI in 5 quiet minutes a day",
    date: "Thu, Dec 10, 2026",
    readTime: "~4 min read",
    weeklyUpdated: "Weekly update · Dec 7",
    welcomeHint: "New here? Every morning we pick 3–5 AI news items in plain language, alongside weekly model rankings and a simple tool directory.",
    welcomeAction: "Got it",
    nav: {
      home: "Home",
      brief: "Daily Brief",
      ranking: "Model Ranking",
      tools: "Tool Directory",
      archive: "Archive",
      about: "About"
    },
    sections: {
      briefTitle: "Daily Brief",
      briefSub: "4 news items worth knowing today",
      whyLabel: "Why it matters",
      sourceLink: "Original source",
      rankingTitle: "Model Ranking",
      rankingSub: "Top 5 overall on Arena",
      rankingColModel: "Model",
      rankingColScore: "Score",
      rankingColChange: "Weekly",
      rankingFull: "See full model ranking",
      toolsTitle: "Tool Directory",
      toolsSub: "Models and tools grouped by company",
      modelsLabel: "Models",
      toolsLabel: "Tools",
      rankPrefix: "Rank #",
      toolsFull: "Browse all tools",
      archiveLink: "Browse Archive",
      aboutLink: "About"
    },
    controls: {
      langLabel: "繁中",
      themeAuto: "System",
      themeLight: "Light",
      themeDark: "Dark",
      themeToggleAria: "Toggle color theme"
    },
    news: [
      {
        id: "n1",
        source: "Anthropic Blog",
        title: "Anthropic launches a more natural voice mode for everyday chat",
        summary: "Anthropic updated Claude's voice mode with much lower pause delay and better awareness of tone. You can talk through notes or practice languages while walking, and interrupt mid-sentence naturally. The update starts rolling out to free users today.",
        why: "AI is moving beyond typing—spoken conversation is now smooth enough for everyday errands.",
        url: "#source-anthropic"
      },
      {
        id: "n2",
        source: "Google Blog",
        title: "Google brings Deep Research directly into Gmail and Docs",
        summary: "Google announced that Gemini Deep Research can now draw from Gmail threads and Docs you choose to share, summarizing project status or travel plans automatically. Instead of copy-pasting scattered notes, one prompt produces a cited summary.",
        why: "For everyday office work, it saves real time inside tools people already use without learning a new workflow.",
        url: "#source-google"
      },
      {
        id: "n3",
        source: "OpenAI News",
        title: "OpenAI opens precise area image editing to free users",
        summary: "OpenAI now lets free ChatGPT users highlight a specific part of a photo to edit—such as removing background clutter or fixing typos on a poster. Tasks that once required paid plans or photo software now work with plain-language requests.",
        why: "Everyday visual tasks like cleaning up slides or photos just became easier without paying for extra software.",
        url: "#source-openai"
      },
      {
        id: "n4",
        source: "The Verge",
        title: "EU activates AI transparency guidelines for synthetic media",
        summary: "The European Union published practical guidelines requiring major platforms and AI makers to clearly label AI-generated video and voice clips. The goal is to help everyday readers tell real footage from synthetic clips, with major companies adopting it by Q1.",
        why: "As synthetic video becomes harder to spot, clear labeling is a baseline safeguard against misinformation.",
        url: "#source-verge"
      }
    ],
    rankings: [
      { rank: 1, name: "Claude Opus 4.5", company: "Claude (Anthropic)", score: 1418, delta: 1, status: "up" },
      { rank: 2, name: "Gemini 2.5 Pro", company: "Gemini (Google)", score: 1412, delta: -1, status: "down" },
      { rank: 3, name: "GPT-5", company: "ChatGPT (OpenAI)", score: 1405, delta: 0, status: "same" },
      { rank: 4, name: "Claude Sonnet 4.5", company: "Claude (Anthropic)", score: 1389, delta: 2, status: "up" },
      { rank: 5, name: "Gemini 2.5 Flash", company: "Gemini (Google)", score: 1374, delta: null, status: "new" }
    ],
    companies: [
      {
        id: "anthropic",
        name: "Claude (Anthropic)",
        models: [
          { name: "Claude Opus 4.5", rank: 1, desc: "Flagship model for deep reasoning, long-form writing, and careful analysis." },
          { name: "Claude Sonnet 4.5", rank: 4, desc: "Balanced speed and quality for daily questions and note synthesis." }
        ],
        tools: [
          { name: "Claude Code", desc: "Command-line coding tool that understands an entire project folder." },
          { name: "Claude Projects", desc: "Keeps related files in one workspace so every chat remembers your context." }
        ]
      },
      {
        id: "google",
        name: "Gemini (Google)",
        models: [
          { name: "Gemini 2.5 Pro", rank: 2, desc: "Versatile model strong at reading long documents, video, and mixed media." },
          { name: "Gemini 2.5 Flash", rank: 5, desc: "Fast, lightweight model well-suited for quick summaries and daily lookups." }
        ],
        tools: [
          { name: "Antigravity", desc: "Development tool for planning, building, and testing web interfaces." },
          { name: "NotebookLM", desc: "Turns uploaded PDFs or web pages into organized notes and audio overviews." }
        ]
      },
      {
        id: "openai",
        name: "ChatGPT (OpenAI)",
        models: [
          { name: "GPT-5", rank: 3, desc: "All-around flagship model that adjusts its thinking depth automatically." }
        ],
        tools: [
          { name: "ChatGPT Canvas", desc: "Split-screen editor for revising drafts side by side with chat." },
          { name: "Deep Research", desc: "Reads across the web to compile a structured, source-cited report." }
        ]
      }
    ]
  }
};

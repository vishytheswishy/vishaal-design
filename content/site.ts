// Every word on the site. The page renders it as HTML, and the fridge prints the same text on its cards.
import mixesJson from "./mixes.json";

export type Link = { label: string; href: string };

export const SITE = {
  url: "https://vishaal.design",
  name: "vishaal yalamanchali",
  description:
    "welcome to my design portfolio, currently i live in sf and am a member of technical staff at darkmatter",
};

export const EMAIL = "vishaal.yalaman@gmail.com";
export const SPOTIFY = "https://open.spotify.com/user/22r7genjh464siu4g3v2ndcbq";
export const LINKEDIN = "https://www.linkedin.com/in/vishaaly/";
export const INSTAGRAM = "https://www.instagram.com/largefreakingsofa/";

export const INTRO = {
  title: "vishaal yalamanchali",
  body: SITE.description,
};

export const PATH = {
  title: "four majors",
  dropped: ["biology (pre-med)", "aerospace engineering", "bioinformatics"],
  finished: "computer science",
  also: [
    { text: "dropped out 3x" },
    { text: "lived in my car (rip thomas)" },
    { text: "worked at mcdonalds and a ramen restaurant" },
    { text: "into photography :)", href: INSTAGRAM, icon: "instagram" },
  ] as { text: string; href?: string; icon?: IconName }[],
};

export type LogoName = "darkmatter" | "pedestal" | "eclipse" | "medeloop" | "aws" | "egnyte";
/** `lines` are printed one per line on the receipt, so each has to fit its width. */
export type Job = {
  logo: LogoName;
  company: string;
  when?: string;
  roles: { lines: string[]; when?: string }[];
  /** Bullets on the job's card, and in the section of the receipt that unfolds on phones. */
  details: string[];
  links?: Link[];
};

export const WORK: Job[] = [
  {
    logo: "darkmatter",
    company: "darkmatter",
    when: "now",
    roles: [{ lines: ["member of technical staff"] }],
    details: [
      "i'm a member of technical staff on the founding team.",
      "darkmatter builds ai infrastructure that runs wherever you operate.",
    ],
  },
  {
    logo: "pedestal",
    company: "pedestal",
    when: "01/25",
    roles: [{ lines: ["founding engineer, hire no. 1,", "then head of product,", "now advisor"] }],
    details: [
      "i joined as the first hire, then led product for my last six months.",
      "i helped close maersk, wayfair and every current customer.",
      "we reached $xm in revenue within the year, and i'm still an advisor.",
    ],
    links: [
      {
        label: "techcrunch",
        href: "https://techcrunch.com/2026/11/17/pedestal-ai-raises-4-7-million-to-agentify-the-supply-chain/",
      },
      { label: "maersk story", href: "https://www.pedestal.ai/customers/maersk" },
      { label: "linkedin", href: "https://www.linkedin.com/posts/friday-brief-w47-ugcPost-7529456973218508800-5dDQ/" },
    ],
  },
  {
    logo: "eclipse",
    company: "eclipse vc",
    when: "11/24",
    roles: [{ lines: ["engineer in residence"] }],
    details: [
      "i was an engineer in residence from november 2024 to january 2025.",
      "i left to become the first hire at pedestal.",
    ],
  },
  {
    logo: "medeloop",
    company: "medeloop ai",
    when: "04/24",
    roles: [{ lines: ["ml engineer, clinical research"] }],
    details: [
      "i built infrastructure for petabyte-scale clinical agents.",
      "i led a grants agent, built on a custom agent framework and lora adapters.",
      "i built a knowledge graph agent that linked lipase levels in pediatric patients to motor tics.",
    ],
  },
  {
    logo: "aws",
    company: "aws",
    roles: [
      { lines: ["ai/ml solutions architect"], when: "12/23" },
      { lines: ["solutions architect"], when: "06/22" },
      { lines: ["intern"], when: "06/21" },
    ],
    details: [
      "i advised 800+ fintech and gen ai startups, then 100+ high-priority gen ai ones.",
      "i built salesparty, which was recognized at the q3 2023 all hands.",
      "i was named startup solutions architect of h1 2023 and sa builder of 2023.",
      "as an intern, i built a feature request tracker that raised traction on startup requests by 78%.",
    ],
  },
  {
    logo: "egnyte",
    company: "egnyte",
    when: "01/21",
    roles: [{ lines: ["software intern"] }],
    details: [
      "as a software intern, i moved the permissions tree out of the jvm.",
      "that improved read performance by 23%.",
    ],
  },
];
export const STARTUPS_ADVISED = "800+";

export const PROJECTS: { name: string; year: string; body: string; links: Link[] }[] = [
  {
    name: "salesparty",
    year: "2023",
    body: "cut account research for aws sellers from 1.5 hours to 20 minutes a week.",
    links: [
      {
        label: "aws on account summaries, 2024",
        href: "https://aws.amazon.com/blogs/machine-learning/aws-boosts-sales-pipeline-using-generative-ai-solution-built-on-amazon-bedrock/",
      },
    ],
  },
  {
    name: "magikarp",
    year: "2024",
    body: "a 7b code model. reinforcement learning taught it aws commands.",
    links: [
      { label: "model", href: "https://huggingface.co/VishaalY/magikarp-7b" },
      { label: "dataset", href: "https://huggingface.co/datasets/VishaalY/synthetic-code-generations" },
    ],
  },
  {
    name: "nuvo",
    year: "2023",
    body: "ask anthony bourdain for restaurants near you. won the mongodb sf ai hackathon.",
    links: [{ label: "devpost", href: "https://devpost.com/software/nuvo" }],
  },
  {
    name: "identify",
    year: "2023",
    body: "identity checks as a managed service. prototyped in figma.",
    links: [
      {
        label: "prototype",
        href: "https://www.figma.com/proto/WUcw1lDudEu3gYgUt6tXT0/Identify-Workflow?node-id=593-779&starting-point-node-id=593%3A779",
      },
    ],
  },
];

export type Article = { title: string; source: string; href: string };
export const READING: Article[] = [
  { title: "dota 2 with large scale deep rl", source: "openai, 2019", href: "https://cdn.openai.com/dota-2.pdf" },
  { title: "training compute-optimal llms", source: "deepmind, 2022", href: "https://arxiv.org/abs/2203.15556" },
  { title: "toy models of superposition", source: "anthropic, 2022", href: "https://arxiv.org/abs/2209.10652" },
];
export const WRITING: Article[] = [
  {
    title: "fine-tune code llama on sagemaker jumpstart",
    source: "aws machine learning blog, 2024",
    href: "https://aws.amazon.com/blogs/machine-learning/fine-tune-code-llama-on-amazon-sagemaker-jumpstart/",
  },
  {
    title: "how to deploy llava models to sagemaker endpoints",
    source: "medium, 2024",
    href: "https://medium.com/@vishaaly/how-to-deploy-llava-models-to-sagemaker-endpoints-25a94a58f98c",
  },
];

export const LOFI = {
  title: "low fidelity dorm music",
  href: "https://soundcloud.com/slipknotisnothere/low-fidelity-dorm-music",
};
export const OUTSIDE: { label: string; href?: string }[] = [
  { label: "mixes", href: SPOTIFY },
  { label: "photography" },
  { label: "full time cat dad" },
  { label: "kind of good at video games, prev top 5k in na val" },
  { label: "one lofi album", href: LOFI.href },
  { label: "a feature on lofi covers", href: "https://www.youtube.com/watch?v=qdlE5HsdI98" },
];

export const CONTACT_NOTE = "reach out about anything you find fascinating.";
export type IconName = "github" | "huggingface" | "linkedin" | "instagram";
export const ELSEWHERE: (Link & { icon: IconName })[] = [
  { label: "github", icon: "github", href: "https://github.com/vishytheswishy" },
  { label: "hugging face", icon: "huggingface", href: "https://huggingface.co/VishaalY" },
  { label: "linkedin", icon: "linkedin", href: LINKEDIN },
  { label: "instagram", icon: "instagram", href: INSTAGRAM },
];

/** The three newest playlists. `bun run mixes` refreshes them. */
export const MIXES = mixesJson.map((mix) => {
  const month = new Date(mix.updated + "T12:00Z").toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
  return {
    name: mix.name.toLowerCase(),
    href: "https://open.spotify.com/playlist/" + mix.id,
    detail: `${mix.songs} songs, last added to ${month.toLowerCase()}`,
  };
});

/** Stops on the scroll, in order. Each is a section of the page. Those with a `nav` label are in the bar at the top. */
export const CHAPTERS: { id: ChapterId; nav?: string }[] = [
  { id: "start", nav: "vishaal" },
  { id: "background" },
  { id: "work", nav: "work" },
  { id: "projects", nav: "projects" },
  { id: "reading" },
  { id: "outside-work" },
  { id: "contact", nav: "contact" },
  { id: "room" },
  { id: "mixes" },
];
export type ChapterId =
  "start" | "background" | "work" | "projects" | "reading" | "outside-work" | "contact" | "room" | "mixes";

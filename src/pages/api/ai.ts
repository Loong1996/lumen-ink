import type { APIRoute } from 'astro';
import { checkActionRateLimit, db, extractClientIp, getSettings, isValidAdminSession, SESSION_COOKIE } from '../../lib/database';
import { publicAI } from '../../lib/privacy';
import { getAiApiKey, normalizeAiBaseUrl } from '../../lib/database/ai-key';
import { PayloadTooLargeError, readBoundedJson } from '../../lib/http';

function resolveAiConfig(settings: Record<string, string>) {
  const baseUrl = normalizeAiBaseUrl(process.env.AI_BASE_URL || settings.ai_base_url || 'https://api.openai.com/v1');
  // Invalid configuration must not redirect another provider's credential
  // or the user's draft to the default model service.
  const apiKey = baseUrl ? getAiApiKey() : '';
  const model = (process.env.AI_MODEL || settings.ai_model || 'gpt-4o-mini').trim();
  return { apiKey, baseUrl, model };
}

function buildHeuristicDigest(title: string, content: string) {
  const plain = content
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*`~_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const headings = Array.from(content.matchAll(/^##+\s+(.+)$/gm))
    .map((m) => m[1].trim())
    .filter(Boolean)
    .slice(0, 3);

  const sentences = plain
    .split(/[。！？!?\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 14);

  const summary = (sentences[0] || title).slice(0, 88);
  const bullets =
    headings.length >= 2
      ? headings.map((h, idx) => `${h}：${(sentences[idx] || summary).slice(0, 56)}`)
      : sentences.slice(0, 3).map((s) => s.slice(0, 68));

  const asciiWords = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const slug = asciiWords.length >= 4 ? asciiWords.slice(0, 48) : `essay-${Date.now().toString(36)}`;

  return {
    slug,
    summary,
    ai_summary: (bullets.length ? bullets : [summary]).map((b) => `- ${b}`).join('\n'),
  };
}

async function callChatCompletion(
  cfg: { apiKey: string; baseUrl: string; model: string },
  messages: { role: 'system' | 'user'; content: string }[],
  maxTokens = 500
): Promise<string> {
  const endpoint = cfg.baseUrl.endsWith('/chat/completions')
    ? cfg.baseUrl
    : `${cfg.baseUrl}/chat/completions`;

  const res = await fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      messages,
      temperature: 0.3,
      max_tokens: maxTokens,
    }),
    signal: AbortSignal.timeout(25_000),
  });

  if (!res.ok) {
    throw new Error(`LLM HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return (data.choices?.[0]?.message?.content || '').trim();
}

export const POST: APIRoute = async ({ request, cookies, clientAddress }) => {
  try {
    const body = await readBoundedJson<Record<string, unknown>>(request, 64 * 1024);
    const mode = String(body.mode || '');
    const settings = getSettings();

    // Mode 1: Admin Studio one-click Post Digest & Slug extraction
    if (mode === 'summarize_post') {
      const token = cookies.get(SESSION_COOKIE)?.value;
      if (!isValidAdminSession(token)) {
        return Response.json({ error: '未登录创作台' }, { status: 401 });
      }

      const title = String(body.title || '').trim().slice(0, 180);
      const content = String(body.content || '').trim().slice(0, 18_000);
      if (!title && !content) {
        return Response.json({ error: '请先填写标题或正文内容' }, { status: 400 });
      }

      const cfg = resolveAiConfig(settings);
      if (!cfg.apiKey) {
        const local = buildHeuristicDigest(title || '未命名文稿', content);
        return Response.json({ ok: true, provider: 'local', ...local });
      }

      try {
        const raw = await callChatCompletion(
          cfg,
          [
            {
              role: 'system',
              content:
                '你是中文独立技术与设计博客编辑。请根据文稿标题和正文输出严格 JSON（不要代码块包裹）：{"slug":"英文连字符短别名(3-6个单词)","summary":"一句话中文导语(不超过70字)","takeaways":["要点1(不超过48字)","要点2(不超过48字)","要点3(不超过48字)"]}',
            },
            {
              role: 'user',
              content: `标题：${title}\n\n正文：\n${content.slice(0, 8000)}`,
            },
          ],
          420
        );

        const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        const parsed = JSON.parse(cleaned) as {
          slug?: string;
          summary?: string;
          takeaways?: string[];
        };
        const fallback = buildHeuristicDigest(title, content);
        const slug = String(parsed.slug || fallback.slug)
          .toLowerCase()
          .replace(/[^a-z0-9-]/g, '-')
          .replace(/-+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 60);
        const summary = String(parsed.summary || fallback.summary).trim().slice(0, 160);
        const takeaways = Array.isArray(parsed.takeaways) && parsed.takeaways.length > 0
          ? parsed.takeaways.slice(0, 4).map((t) => `- ${String(t).replace(/^[-*•\s]+/, '').trim()}`).join('\n')
          : fallback.ai_summary;

        return Response.json({
          ok: true,
          provider: 'llm',
          slug: slug || fallback.slug,
          summary,
          ai_summary: takeaways,
        });
      } catch {
        const local = buildHeuristicDigest(title || '未命名文稿', content);
        return Response.json({ ok: true, provider: 'local-fallback', ...local });
      }
    }

    // Mode 2: Public Cmd+K Site Knowledge Base Q&A
    if (mode === 'ask_site') {
      if (settings.enable_ai_assistant === '0') {
        return Response.json({ error: '站内 AI 知识库问答当前已关闭' }, { status: 403 });
      }

      const external=publicAI(settings);
      if (external && body.consent!==external.version)
        return Response.json({error:'请先核对并同意本次外部问答的数据处理说明。'},{status:403});
      const ip = extractClientIp(request, clientAddress);
      if (!checkActionRateLimit(`ai_ask:${ip}`, 6000)) {
        return Response.json({ error: '提问过于频繁，请稍候片刻再试' }, { status: 429 });
      }

      const question = String(body.question || '').trim().slice(0, 200);
      if (!question) {
        return Response.json({ error: '请输入你想了解的问题' }, { status: 400 });
      }

      // Answer identity questions from the public profile even without an LLM.
      if (/^(?:请问)?(?:你是谁|你是做什么的|站长是谁|作者是谁|介绍一下(?:你自己|站长|作者)|who are you)[。!！?？]*$/i.test(question)) {
        const name = [settings.owner_name, settings.owner_alias].filter(Boolean).join(' · ');
        const intro = [settings.hero_verb_1, settings.hero_italic, settings.hero_verb_2]
          .filter(Boolean).join(' ').replace(/ +([，。！？])/g, '$1');
        return Response.json({
          ok: true, provider: 'local-kb',
          answer: [name, settings.hero_badge, intro].filter(Boolean).join('\n'),
          sources: [{ title: '关于 ' + settings.owner_name, url: '/about' }, { title: '开源项目', url: '/projects' }],
        });
      }
      const posts = db
        .prepare(
          "SELECT slug, title, summary, category, content FROM posts WHERE draft = 0 AND access_password = '' ORDER BY pinned DESC, id DESC LIMIT 12"
        )
        .all() as { slug: string; title: string; summary: string; category: string; content: string }[];

      const notes = db
        .prepare('SELECT title, content, created_at FROM notes WHERE is_private = 0 ORDER BY id DESC LIMIT 6')
        .all() as { title: string; content: string; created_at: string }[];

      const projects = db
        .prepare('SELECT name, tagline, description, status FROM projects ORDER BY sort_order ASC, id DESC LIMIT 6')
        .all() as { name: string; tagline: string; description: string; status: string }[];

      // Score posts by keyword overlap with question
      const terms = question
        .toLowerCase()
        .split(/[\s,，。？?!！、]+/)
        .filter((t) => t.length >= 2);

      const scoredPosts = posts
        .map((p) => {
          const hay = `${p.title} ${p.summary} ${p.category} ${p.content}`.toLowerCase();
          let score = 0;
          for (const t of terms) {
            if (hay.includes(t)) score += 3;
          }
          if (hay.includes(question.toLowerCase())) score += 8;
          return { post: p, score };
        })
        .sort((a, b) => b.score - a.score);

      const topPosts = scoredPosts.slice(0, 4).map((s) => s.post);
      const sources = topPosts.slice(0, 3).map((p) => ({
        title: p.title,
        url: `/posts/${encodeURIComponent(p.slug)}`,
      }));

      const cfg = external ? resolveAiConfig(settings) : null;
      if (!cfg?.apiKey) {
        const matched = scoredPosts.filter((s) => s.score > 0).map((s) => s.post);
        const picks = matched.length > 0 ? matched.slice(0, 2) : topPosts.slice(0, 2);
        const synth =
          picks.length > 0
            ? `根据站内公开笔墨记录（作者：${settings.owner_name}，状态：${settings.status_text}）：\n` +
              picks.map((p) => `• 《${p.title}》：${p.summary}`).join('\n') +
              (projects.length > 0 ? `\n• 相关项目：${projects.slice(0, 2).map((pr) => `${pr.name}（${pr.tagline}）`).join('、')}。` : '')
            : `站内暂未检索到与「${question}」直接相关的段落。你可以浏览文稿目录或前往留言板直接向 ${settings.owner_name} 提问。`;

        return Response.json({
          ok: true,
          provider: 'local-kb',
          answer: synth,
          sources,
        });
      }

      const kbContext = [
        `站点主人：${settings.owner_name}（${settings.owner_alias}，${settings.hero_badge}，${settings.hero_subtitle}），当前状态：${settings.status_text}`,
        `关于主人：${settings.about_markdown.slice(0, 600)}`,
        '--- 代表文稿 ---',
        ...topPosts.map(
          (p) => `标题：《${p.title}》(/posts/${p.slug})\n摘要：${p.summary}\n节选：${p.content.slice(0, 650)}`
        ),
        '--- 近期手记 ---',
        ...notes.slice(0, 3).map((n) => `${n.created_at} ${n.title ? `【${n.title}】` : ''}${n.content.slice(0, 180)}`),
        '--- 开源项目 ---',
        ...projects.map((pr) => `${pr.name} (${pr.status})：${pr.tagline} — ${pr.description}`),
      ].join('\n\n');

      try {
        const answer = await callChatCompletion(
          cfg,
          [
            {
              role: 'system',
              content: `你是 ${settings.owner_name} 个人网站「${settings.brand_title}」的站内知识库助手。请严格依据下方提供的站内真实内容，用温润、简洁、克制的中文（180字以内）回答访客问题。不要编造站外未提及的经历；若站内未提及，请坦诚说明。`,
            },
            {
              role: 'user',
              content: `【站内知识库】\n${kbContext}\n\n【访客提问】\n${question}`,
            },
          ],
          380
        );

        return Response.json({
          ok: true,
          provider: 'llm',
          answer: answer || '暂时无法生成回答，请直接翻阅下方参考文稿。',
          sources,
        });
      } catch {
        return Response.json({
          ok: true,
          provider: 'fallback',
          answer:
            topPosts.length > 0
              ? `根据站内文稿记录，建议参考《${topPosts[0].title}》：${topPosts[0].summary}`
              : 'AI 服务响应超时，请稍后再试或直接检索下方文稿。',
          sources,
        });
      }
    }

    return Response.json({ error: '未知 AI 模式' }, { status: 400 });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return Response.json({ error: err.message }, { status: 413 });
    }
    return Response.json({ error: 'AI 请求解析失败' }, { status: 400 });
  }
};

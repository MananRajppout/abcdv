// Auto-extract concepts and ideas from chat messages
export function extractConcepts(messages, chatTitle, chatId, repos) {
  const concepts = []
  const repoNames = repos || []

  const fullText = messages.map(m => m.content).join('\n')

  // Extract ideas — sentences with action/idea indicators
  const ideaPatterns = [
    /(?:we should|we need to|idea:|concept:|feature:|todo:|action item:|consider|build|implement|add|create)\s+([^.!?\n]{15,120})/gi,
    /(?:^|\n)[-*•]\s+([A-Z][^.\n]{15,100})/gm,
    /(?:important|key|note|remember|don't forget)[:\s]+([^.!?\n]{15,100})/gi,
  ]

  ideaPatterns.forEach(pattern => {
    let m
    while ((m = pattern.exec(fullText)) !== null) {
      const text = m[1].trim()
      if (text.length > 10) {
        // Detect which projects this relates to
        const relatedProjects = repoNames.filter(r =>
          fullText.toLowerCase().includes(r.toLowerCase())
        )
        concepts.push({
          title: text.slice(0, 200),
          source_type: 'chat',
          source_id: chatId,
          source_chat: chatTitle,
          projects: relatedProjects,
          tags: detectTags(text)
        })
      }
    }
  })

  return concepts.slice(0, 20) // max 20 per chat
}

// Extract project mentions and highlight positions
export function extractHighlights(content, repoNames) {
  const highlights = []
  if (!repoNames?.length) return highlights

  repoNames.forEach(repo => {
    const re = new RegExp('\\b' + repo.replace(/-/g,'[- ]') + '\\b', 'gi')
    let m
    while ((m = re.exec(content)) !== null) {
      highlights.push({ repo, start: m.index, end: m.index + m[0].length, text: m[0] })
    }
  })
  return highlights
}

function detectTags(text) {
  const tags = []
  const lower = text.toLowerCase()
  if (lower.match(/api|endpoint|route/)) tags.push('api')
  if (lower.match(/ui|frontend|component|page/)) tags.push('frontend')
  if (lower.match(/db|database|sql|table/)) tags.push('database')
  if (lower.match(/auth|login|security|jwt/)) tags.push('security')
  if (lower.match(/bug|fix|error|broken/)) tags.push('bug')
  if (lower.match(/deploy|server|hosting/)) tags.push('devops')
  return tags
}

import {
    Chapter,
    ChapterDetails,
    HomeSection,
    HomeSectionType,
    SourceManga,
    PartialSourceManga,
    Tag,
    TagSection,
} from '@paperback/types'

export class Parser {

    parseMangaDetails($: any, mangaId: string): SourceManga {

        const title = $('h1.manga-title').text().trim()
        const image = $('.manga-cover img').attr('src') ?? ''
        let desc = $('.manga-plot').text().trim()

        const alternatives = $('.manga-alt')
            .text()
            .replace(/^Titoli alternativi:\s*/i, '')
            .split(',')
            .map((x: string) => x.trim())
            .filter(Boolean)

        const facts: Record<string, string> = {}

        for (const item of $('.manga-facts > div').toArray()) {
            const key = $('dt', item).text().trim().replace(/:$/, '')
            facts[key] = $('dd', item).text().trim()
        }

        const author = facts['Autore'] ?? ''
        const artist = facts['Artista'] ?? ''

        const statusMap: Record<string, string> = {
            'In corso': 'Ongoing',
            'Finito': 'Completed',
            'Droppato': 'Cancelled',
            'In pausa': 'Hiatus'
        }

        const status = statusMap[facts['Stato']] ?? 'Unknown'

        const rating = Number(
            $('.rating-score strong').text().trim().replace(',', '.')
        ) || 0


        if (rating > 0) {
            desc = `⭐ Valutazione: ${rating.toFixed(2)}/10\n\n${desc}`
        }

        const tags: Tag[] = []

        for (const item of $('.hero-chips a').toArray()) {
            const href = $(item).attr('href') ?? ''
            const id = href.match(/[?&]genre=([^&#]+)/)?.[1] ?? ''
            const label = $(item).text().trim()

            if (id && label) {
                tags.push(App.createTag({
                    id: decodeURIComponent(id),
                    label
                }))
            }
        }

        const hentai = tags.some(x =>
            ['hentai', 'adulti', 'smut', 'maturo'].includes(x.id)
        )

        return App.createSourceManga({
            id: mangaId,
            mangaInfo: App.createMangaInfo({
                titles: [...new Set([title, ...alternatives].filter(Boolean))],
                image,
                desc,
                author,
                artist,
                status,
                rating,
                hentai,
                tags: [
                    App.createTagSection({
                        id: '0',
                        label: 'Generi',
                        tags
                    })
                ]
            })
        })
    }


        parseChapters($: any, mangaId: string, source: any): Chapter[] {
        const chapters: Chapter[] = []

        for (const item of $('.ch-row').toArray().reverse()) {
            const id = $(item).attr('data-chapter') ?? ''
            const name = $('.ch-name', item).text().trim()
            const match = name.match(/\d+(?:[.,]\d+)?/)
            const chapNum = match
                ? Number(match[0].replace(',', '.'))
                : 0


            const dateText = $('.ch-date', item).text().trim()

            const months = [
                'gennaio', 'febbraio', 'marzo',
                'aprile', 'maggio', 'giugno',
                'luglio', 'agosto', 'settembre',
                'ottobre', 'novembre', 'dicembre'
            ]

            const dateMatch = dateText.match(
                /(\d{1,2})\s+([a-z]+)\s+(\d{4})/i
            )

            let time = new Date(0)

            if (dateMatch) {
                const month = months.indexOf(
                    dateMatch[2].toLowerCase()
                )

                if (month >= 0) {
                    time = new Date(
                        Number(dateMatch[3]),
                        month,
                        Number(dateMatch[1])
                    )
                }
            }

            if (!id) continue

            chapters.push(
                App.createChapter({
                    id,
                    name,
                    chapNum,
                    time,
                    langCode: 'it',
                })
            )
        }

        return chapters
    }

    parseChapterDetails($: any, mangaId: string, id: string): ChapterDetails {
        const pages: string[] = []
        for (const item of $('img.reader-page').toArray()) {
            const imageUrl = $(item).attr('src')
            if (!imageUrl) continue
            pages.push(imageUrl.trim())
        }
        return App.createChapterDetails({
            id,
            mangaId,
            pages,
        })
    }



    parseTags($: any, baseUrl: any): TagSection[] {

        const groups = [
            { key: 'genre', label: 'Generi' },
            { key: 'type', label: 'Tipologia' },
            { key: 'status', label: 'Stato' },
            { key: 'year', label: 'Anno di pubblicazione' },
            { key: 'sort', label: 'Ordinamento' }
        ]

        const sections: TagSection[] = []

        for (const group of groups) {

            const tags: Tag[] = []
            const seen = new Set<string>()

            for (const item of $(`input[name="${group.key}"]`).toArray()) {

                const value = $(item).attr('value') ?? ''
                const label = $(item).parent()
                    .find('.check-label').text().trim()

                if (!value || !label || seen.has(value)) continue

                seen.add(value)

                tags.push(App.createTag({
                    id: `${group.key}:${value}`,
                    label
                }))
            }

            sections.push(App.createTagSection({
                id: group.key,
                label: group.label,
                tags
            }))
        }

        return sections
    }

    parseSearchResults($: any): PartialSourceManga[] {
        const results: PartialSourceManga[] = []
        for (const item of $('.card.archive-card').toArray()) {
            const id = (($('a', item).attr('href') ?? '').match(/[0-9]+\/[a-zA-Z0-9\-]+/i) ?? ['null'])[0] ?? ''

            const title = $('.card-title a', item).attr('title') ?? ''
            const image = $('.card-cover img', item).attr('src') ?? ''
            
            results.push(
                App.createPartialSourceManga({
                    image,
                    title: title,
                    mangaId: id,
                    subtitle: undefined,
                })
            )
        }
        return results
    }


    parseHomeSections($: any, sectionCallback: (section: HomeSection) => void): void {

        const sections = [
            {
                id: '1',
                title: 'Ultimi capitoli aggiornati',
                selector: '#latest-grid .card',
                link: '.card-title a',
                cover: '.card-cover img',
                subtitle: '.ch-list .ch'
            },
            {
                id: '2',
                title: 'Manga più popolari',
                selector: '.top-item',
                link: '',
                cover: '.top-cover img',
                subtitle: '.top-meta'
            },
            {
                id: '3',
                title: 'Manga di tendenza',
                selector: '.slide',
                link: '.slide-title a',
                cover: '.slide-cover img',
                subtitle: '.slide-chapter'
            },
            {
                id: '4',
                title: 'Ultimi manga aggiunti',
                selector: '.added-item',
                link: '.added-name',
                cover: '.added-cover img',
                subtitle: '.added-meta'
            }
        ]

        for (const config of sections) {
            const items: PartialSourceManga[] = []
            const seen = new Set<string>()

            for (const item of $(config.selector).toArray()) {

                const link = config.link
                    ? $(config.link, item).first()
                    : $(item)

                const href = link.attr('href') ?? ''
                const id = href.match(/\/manga\/(\d+\/[^/?#]+)/)?.[1] ?? ''

                const image = $(config.cover, item).attr('src') ?? ''

                const title = config.id === '2'
                    ? $('.top-name', item).text().trim()
                    : link.text().trim()

                const sub = $(config.subtitle, item).first()

                const subtitle = sub.attr('title')
                    ?? sub.text().trim()

                if (!id || !title || !image || seen.has(id)) continue

                seen.add(id)

                items.push(App.createPartialSourceManga({
                    mangaId: id,
                    title,
                    image,
                    subtitle
                }))
            }

            const section = App.createHomeSection({
                id: config.id,
                title: config.title,
                containsMoreItems: config.id === '1',
                type: HomeSectionType.singleRowNormal
            })

            section.items = items
            sectionCallback(section)
        }
    }


    parseViewMore($: any): PartialSourceManga[] {

        const results: PartialSourceManga[] = []
        const seen = new Set<string>()

        for (const item of $('#latest-grid .card').toArray()) {

            const link = $('.card-title a', item)
            const href = link.attr('href') ?? ''
            const id = href.match(/\/manga\/(\d+\/[^/?#]+)/)?.[1] ?? ''
            const title = link.text().trim()
            const image = $('.card-cover img', item).attr('src') ?? ''
            const subtitle = $('.ch-list .ch', item)
                .first().attr('title') ?? ''

            if (!id || !title || !image || seen.has(id)) continue

            seen.add(id)

            results.push(App.createPartialSourceManga({
                mangaId: id,
                title,
                image,
                subtitle
            }))
        }

        return results
    }
}

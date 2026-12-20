import {
    Chapter,
    ChapterDetails,
    ContentRating,
    HomeSection,
    PagedResults,
    SearchRequest,
    SourceInfo,
    SourceIntents,
    SourceManga,
    BadgeColor,
    SearchResultsProviding,
    MangaProviding,
    ChapterProviding,
    HomePageSectionsProviding,
    TagSection,
    PartialSourceManga,
} from '@paperback/types'

import { Parser } from './parser'
import { URLBuilder } from './helper'

const MW_DOMAIN = 'https://www.mangaworld.me'

export const MangaWorldInfo: SourceInfo = {
    version: '3.2.0',
    name: 'MangaWorld',
    description: 'Extension that pulls manga from MangaWorld (0.8).',
    author: 'NmN',
    authorWebsite: 'http://github.com/pandeynmm',
    icon: 'icon.png',
    contentRating: ContentRating.EVERYONE,
    language: 'it',
    websiteBaseURL: MW_DOMAIN,
    sourceTags: [
        {
            text: 'ITALIAN',
            type: BadgeColor.GREY,
        },
    ],
    intents: SourceIntents.MANGA_CHAPTERS | SourceIntents.HOMEPAGE_SECTIONS | SourceIntents.CLOUDFLARE_BYPASS_REQUIRED,
}

export class MangaWorld implements SearchResultsProviding, MangaProviding, ChapterProviding, HomePageSectionsProviding { 
    baseUrl = MW_DOMAIN
    constructor(private cheerio: CheerioAPI) {}
    RETRIES = 10
    parser = new Parser()

    requestManager = App.createRequestManager({
        requestsPerSecond: 8,
    })
    
    getMangaShareUrl(mangaId: string): string {
        return `${this.baseUrl}/manga/${mangaId}`
    }

    async getMangaDetails(mangaId: string): Promise<SourceManga> {
        const request = App.createRequest({
            url: `${this.baseUrl}/manga/${mangaId}`,
            method: 'GET',
        })
        const response = await this.requestManager.schedule(request, this.RETRIES)
        const $ = this.cheerio.load(response.data)
        return this.parser.parseMangaDetails($, mangaId)
    }

    async getChapters(mangaId: string): Promise<Chapter[]> {
        const request = App.createRequest({
            url: `${this.baseUrl}/manga/${mangaId}`,
            method: 'GET',
        })
        const response = await this.requestManager.schedule(request, this.RETRIES)
        const $ = this.cheerio.load(response.data)
        return this.parser.parseChapters($, mangaId, this)
    }

    async getChapterDetails(mangaId: string, chapterId: string): Promise<ChapterDetails> {
        const request = App.createRequest({
            url: `${this.baseUrl}/manga/${mangaId}/read/${chapterId}/?style=list`,
            method: 'GET',
        })
        const response = await this.requestManager.schedule(request, this.RETRIES)
        const $ = this.cheerio.load(response.data)
        return this.parser.parseChapterDetails($, mangaId, chapterId)
    }

    async getSearchTags(): Promise<TagSection[]> {
        const request = App.createRequest({
            url: `${this.baseUrl}/archive`,
            method: 'GET',
        })
        const response = await this.requestManager.schedule(request, this.RETRIES)
        const $ = this.cheerio.load(response.data)
        return this.parser.parseTags($, this.baseUrl)
    }

    async getSearchResults(query: SearchRequest, metadata: any): Promise<PagedResults> {
        let page = metadata?.page ?? 1
        if (page == -1) return App.createPagedResults({ results: [], metadata: { page: -1 } })
        const request = this.constructSearchRequest(page, query)
        const data = await this.requestManager.schedule(request, this.RETRIES)
        const $ = this.cheerio.load(data.data)
        const manga = this.parser.parseSearchResults($)
        page++
        if (manga.length < 20) page = -1
        return App.createPagedResults({
            results: manga,
            metadata: { page: page },
        })
    }

    async getHomePageSections(sectionCallback: (section: HomeSection) => void): Promise<void> {
        const request = App.createRequest({
            url: `${this.baseUrl}`,
            method: 'GET',
        })
        const response = await this.requestManager.schedule(request, this.RETRIES)
        const $ = this.cheerio.load(response.data)
        this.parser.parseHomeSections($, sectionCallback)
    }


    async getViewMoreItems(sectionId: string, metadata: any): Promise<PagedResults> {

        const page = metadata?.page ?? 1

        if (sectionId !== '1' || page === -1) {
            return App.createPagedResults({
                results: [],
                metadata: { page: -1 }
            })
        }

        const request = App.createRequest({
            url: `${this.baseUrl}/?page=${page}`,
            method: 'GET'
        })

        const response = await this.requestManager.schedule(
            request, this.RETRIES
        )

        const $ = this.cheerio.load(response.data)
        const results = this.parser.parseViewMore($)
        const hasNext = $('link[rel="next"], a[rel="next"]').length > 0

        return App.createPagedResults({
            results,
            metadata: {
                page: hasNext && results.length > 0 ? page + 1 : -1
            }
        })
    }

    protected convertTime(timeAgo: string): Date {
        let time: Date
        let trimmed = Number((/\d*/.exec(timeAgo) ?? [])[0])
        trimmed = trimmed == 0 && timeAgo.includes('a') ? 1 : trimmed
        if (timeAgo.includes('mins') || timeAgo.includes('minutes') || timeAgo.includes('minute')) {
            time = new Date(Date.now() - trimmed * 60000)
        } else if (timeAgo.includes('hours') || timeAgo.includes('hour')) {
            time = new Date(Date.now() - trimmed * 3600000)
        } else if (timeAgo.includes('days') || timeAgo.includes('day')) {
            time = new Date(Date.now() - trimmed * 86400000)
        } else if (timeAgo.includes('year') || timeAgo.includes('years')) {
            time = new Date(Date.now() - trimmed * 31556952000)
        } else {
            time = new Date(timeAgo)
        }
        return time
    }

    async getCloudflareBypassRequestAsync() {
        return App.createRequest({
            url: this.baseUrl,
            method: 'GET',
            headers: {
                'referer': `${this.baseUrl}/`,
                'origin': `${this.baseUrl}/`,
                'user-agent': await this.requestManager.getDefaultUserAgent()
            }
        })
    }


    constructSearchRequest(page: number, query: SearchRequest): any {

        const filters: Record<string, string[]> = {
            genre: [],
            type: [],
            status: [],
            year: [],
            sort: [],
            exclude: []
        }

        for (const tag of query.includedTags ?? []) {

            const id = tag.id
            const separator = id.indexOf(':')

            if (separator < 0) {
                filters.genre.push(id)
                continue
            }

            const key = id.slice(0, separator)
            const value = id.slice(separator + 1)

            if (filters[key]) {
                filters[key].push(value)
            }
        }

        for (const tag of query.excludedTags ?? []) {
            if (tag.id.startsWith('genre:')) {
                filters.exclude.push(tag.id.slice(6))
            }
        }

        const parameters: string[] = [
            `keyword=${encodeURIComponent(query.title ?? '')}`,
            `page=${page}`,
            `sort=${encodeURIComponent(filters.sort[0] ?? 'most_read')}`
        ]

        for (const key of ['genre', 'type', 'status', 'year', 'exclude']) {
            for (const value of filters[key]) {
                parameters.push(`${key}=${encodeURIComponent(value)}`)
            }
        }

        return App.createRequest({
            url: `${this.baseUrl}/archive?${parameters.join('&')}`,
            method: 'GET'
        })
    }
}

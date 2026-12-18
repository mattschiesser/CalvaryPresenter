import {formatBibleText,loadJsonBible} from "../drawer/bible/scripture"
import {parsePassage,passageText} from "./sundayKit"

export async function readPassage(input:string,version:string){
    const ref=parsePassage(input)
    const bible=await loadJsonBible(version)
    if(!bible)throw Error("Could not load this Bible. Check your connection or choose a local Bible.")
    const match=bible.bookSearch(ref.book+" "+ref.chapter+":1")
    if(!match?.book)throw Error("Book not found. Use the full book name.")
    const book=await bible.getBook(match.book)
    const chapter=await book.getChapter(ref.chapter)
    if(Number(chapter?.data?.number)!==ref.chapter)throw Error("Chapter unavailable in this translation.")
    const verses=chapter?.data?.verses || []
    const max=Number(verses[verses.length-1]?.number || verses.length)
    const body=passageText(input,n=>{
        const verse=chapter.getVerse(n)
        if(Number(verse?.data?.number)!==n)return ""
        const html=formatBibleText(verse.getHTML(),true)
        return html.replace(/<[^>]*>/g,"").replace(/\s+/g," ").trim()
    },max)
    const title=book.name+" "+ref.chapter+(ref.last ? ":"+ref.first+(ref.last===ref.first?"":"–"+ref.last):"")
    return {body,title}
}

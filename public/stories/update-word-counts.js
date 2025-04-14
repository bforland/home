/**
 * Story Word Count Updater
 * 
 * This script:
 * 1. Scans all story chapters in the stories directory
 * 2. Calculates word counts for each chapter
 * 3. Updates the index.json with current counts and adds today's entry to daily counts
 * 
 * Run this script daily after adding content to your stories
 */

const fs = require('fs');
const path = require('path');

// Configuration
const STORIES_DIR = path.join(__dirname);
const INDEX_FILE = path.join(STORIES_DIR, 'index.json');

// Helper function to count words in plain text content
function countWordsInText(textContent) {
    return textContent.split(/\s+/).filter(word => word.length > 0).length;
}

// Helper function to read and parse the index file
function readIndexFile() {
    return JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
}

// Helper function to write the updated index file
function writeIndexFile(data) {
    fs.writeFileSync(INDEX_FILE, JSON.stringify(data, null, 4), 'utf8');
}

// Main function to update word counts
async function updateWordCounts() {
    try {
        // Read the current index data
        const indexData = readIndexFile();
        const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD format
        
        // Track today's total word count changes
        let todaysTotalNewWords = 0;
        
        // For each story
        for (const story of indexData.stories) {
            const storyDir = path.join(STORIES_DIR, story.id);
            
            // Skip if the story directory doesn't exist
            if (!fs.existsSync(storyDir)) continue;
            
            // Get the previous total word count
            const previousTotalWordCount = story.totalWordCount || 0;
            let newTotalWordCount = 0;
            
            // Process each chapter
            for (const chapter of story.chapters) {
                const chapterFile = path.join(storyDir, `chapter-${chapter.number}.html`);
                
                // Skip if the chapter file doesn't exist
                if (!fs.existsSync(chapterFile)) continue;
                
                // Get the previous chapter word count
                const previousChapterWordCount = chapter.wordCount || 0;
                
                // Look for a text file instead of HTML
                const textFile = path.join(storyDir, `chapter-${chapter.number}.txt`);
                
                // Skip if the text file doesn't exist
                if (!fs.existsSync(textFile)) continue;
                
                // Calculate the new word count from the text file
                const chapterContent = fs.readFileSync(textFile, 'utf8');
                const newChapterWordCount = countWordsInText(chapterContent);
                
                // Update the chapter word count
                chapter.wordCount = newChapterWordCount;
                chapter.lastUpdated = today;
                
                // Add to the story total
                newTotalWordCount += newChapterWordCount;
            }
            
            // Update the story total word count
            story.totalWordCount = newTotalWordCount;
            story.lastUpdated = today;
            
            // Calculate words added today for this story
            const wordsAddedToday = newTotalWordCount - previousTotalWordCount;
            if (wordsAddedToday > 0) {
                todaysTotalNewWords += wordsAddedToday;
            }
        }
        
        // Only update daily counts if words were added today
        if (todaysTotalNewWords > 0) {
            // Check if we already have an entry for today
            const todayEntry = indexData.dailyCounts.find(entry => entry.date === today);
            
            if (todayEntry) {
                // Update existing entry
                todayEntry.count = todaysTotalNewWords;
            } else {
                // Add a new entry
                indexData.dailyCounts.push({
                    date: today,
                    count: todaysTotalNewWords
                });
            }
        }
        
        // Write the updated data back to the index file
        writeIndexFile(indexData);
        
        console.log(`✅ Word counts updated successfully.`);
        console.log(`📊 Total words added today: ${todaysTotalNewWords}`);
        
    } catch (error) {
        console.error('Error updating word counts:', error);
    }
}

// Run the update
updateWordCounts();

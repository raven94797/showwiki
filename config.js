/**
 * 配置模块 - 包含所有全局配置信息（仅读取版本）
 */

const CONFIG = {
    DEBUG_MODE: true,
    
    currentPage: 'home',
    
    isLoading: false,
    
    currentRequest: null,
    requestedPage: null,
    lastLoadedPage: null,
    
    paperMode: true,
    
    IMAGES: {
        BASE_PATH: 'images/',
        DEFAULT_EXTENSION: 'jpg',
        SYNTAX: {
            PATTERN: /（([a-z]+)（(\d+)），([^）]+)）/g,
            SINGLE: /（([a-z]+)（(\d+)），([^）]+)）/
        }
    },
    
    JSON_PATH: 'json/wiki-backup-2026-06-29.json',
    
    wikiData: null,
    
    FALLBACK_DATA: {
        'home': {
            title: 'BNU-iGEM 2025',
            content: `<div class="home-container">
    <div class="home-hero">
        <h1 class="home-title">🧬 BNU-iGEM 2025</h1>
        <p class="home-subtitle">智能合成生物学平台</p>
    </div>
    <div class="home-content">
        <div class="home-section">
            <h2>Welcome</h2>
            <p>欢迎来到北师珠iGEM项目页面。本项目致力于通过合成生物学方法解决环境问题。</p>
        </div>
        <div class="home-cards">
            <div class="home-card" onclick="loadWikiContent('description')">
                <span class="card-icon">📋</span>
                <h3>Project</h3>
                <p>查看项目描述、设计方案和实施计划</p>
            </div>
            <div class="home-card" onclick="loadWikiContent('engineering')">
                <span class="card-icon">🔬</span>
                <h3>Wet Lab</h3>
                <p>了解实验室工作、实验记录和研究成果</p>
            </div>
            <div class="home-card" onclick="loadWikiContent('ihp')">
                <span class="card-icon">🤝</span>
                <h3>Human Practice</h3>
                <p>探索人文实践、教育和合作活动</p>
            </div>
        </div>
    </div>
</div>`,
            features: { timeline: false, comments: false }
        }
    }
};

if (typeof module !== 'undefined' && module.exports) {
    module.exports = CONFIG;
}
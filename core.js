/**
 * 核心功能模块 - 应用初始化、导航、内容加载和渲染（仅读取版本）
 */

function initApp() {
    initNavigation();
    loadWikiContent();
    bindEventListeners();
}

function initNavigation() {
    const navLinks = document.querySelectorAll('.nav-link');
    const hash = window.location.hash.substring(1) || 'home';
    
    CONFIG.requestedPage = hash;
    CONFIG.currentPage = hash;
    
    navLinks.forEach(link => {
        const page = link.getAttribute('data-page');
        link.classList.toggle('active', page === hash);
        
        link.addEventListener('click', function(e) {
            e.preventDefault();
            const targetPage = this.getAttribute('data-page');
            
            if (targetPage === CONFIG.currentPage && CONFIG.lastLoadedPage === targetPage) {
                return;
            }
            
            navLinks.forEach(l => l.classList.remove('active'));
            this.classList.add('active');
            
            window.location.hash = targetPage;
            
            CONFIG.requestedPage = targetPage;
            CONFIG.currentPage = targetPage;
            
            loadWikiContent();
        });
    });
    
    window.addEventListener('hashchange', function() {
        const hash = window.location.hash.substring(1) || 'home';
        if (CONFIG.BIN_IDS[hash]) {
            CONFIG.requestedPage = hash;
            CONFIG.currentPage = hash;
            loadWikiContent();
        }
    });
}

function getLocalData() {
    try {
        const stored = localStorage.getItem(CONFIG.LOCAL_STORAGE_KEY);
        if (stored) {
            return JSON.parse(stored);
        }
    } catch (error) {
        console.error('读取本地数据失败:', error);
    }
    return null;
}

function saveLocalData(data) {
    try {
        localStorage.setItem(CONFIG.LOCAL_STORAGE_KEY, JSON.stringify(data));
        if (CONFIG.DEBUG_MODE) console.log('[DEBUG] 数据已保存到本地存储');
    } catch (error) {
        console.error('保存本地数据失败:', error);
    }
}

async function loadWikiContent() {
    const container = document.getElementById('wikiContent');
    const loading = document.getElementById('contentLoading');
    
    if (!container || !loading) {
        console.error('无法找到 wikiContent 或 contentLoading 元素');
        return;
    }
    
    if (CONFIG.currentPage === 'home') {
        loading.style.display = 'none';
        renderWikiContent(CONFIG.FALLBACK_DATA['home']);
        return;
    }
    
    container.innerHTML = '';
    container.style.display = 'none';
    
    loading.style.display = 'block';
    loading.innerHTML = `
        <div class="loading-spinner"></div>
        <p>正在加载 ${CONFIG.currentPage} 内容...</p>
    `;
    
    CONFIG.isLoading = true;
    
    if (CONFIG.DEBUG_MODE) {
        console.log(`[DEBUG] 开始加载页面: ${CONFIG.currentPage}`);
    }
    
    try {
        let pageData = null;
        
        if (CONFIG.USE_LOCAL_DATA) {
            const localData = getLocalData();
            if (localData && localData.pages && localData.pages[CONFIG.currentPage]) {
                const pageInfo = localData.pages[CONFIG.currentPage];
                if (pageInfo.record) {
                    pageData = pageInfo.record;
                    if (CONFIG.DEBUG_MODE) console.log('[DEBUG] 从本地存储读取数据');
                } else if (pageInfo.content) {
                    pageData = pageInfo;
                    if (CONFIG.DEBUG_MODE) console.log('[DEBUG] 从本地存储读取数据(直接content)');
                }
            }
        }
        
        if (!pageData) {
            if (CONFIG.FALLBACK_DATA[CONFIG.currentPage]) {
                pageData = CONFIG.FALLBACK_DATA[CONFIG.currentPage];
                if (CONFIG.DEBUG_MODE) console.log('[DEBUG] 使用备用数据');
            }
        }
        
        if (pageData) {
            renderWikiContent(pageData);
        } else {
            showError('未找到页面数据，请先导入数据文件');
        }
        
    } catch (error) {
        console.error('加载Wiki内容失败:', error);
        
        if (CONFIG.FALLBACK_DATA[CONFIG.currentPage]) {
            if (CONFIG.DEBUG_MODE) console.log(`[DEBUG] 对 ${CONFIG.currentPage} 使用备用数据`);
            renderWikiContent(CONFIG.FALLBACK_DATA[CONFIG.currentPage]);
        } else {
            showError(`加载失败: ${error.message}`);
        }
    } finally {
        CONFIG.isLoading = false;
    }
}

function renderWikiContent(data) {
    if (CONFIG.DEBUG_MODE) {
        console.log('[DEBUG] 开始渲染内容');
        console.log('[DEBUG] requestedPage:', CONFIG.requestedPage);
        console.log('[DEBUG] currentPage:', CONFIG.currentPage);
        console.log('[DEBUG] 数据:', data);
    }
    
    CONFIG.currentPageData = data;
    
    CONFIG.rawContent = data ? (data.markdown || '') : '';
    
    const container = document.getElementById('wikiContent');
    const loading = document.getElementById('contentLoading');
    
    if (!container || !loading) {
        console.error('无法找到 wikiContent 或 contentLoading 元素');
        return;
    }
    
    if (CONFIG.requestedPage && CONFIG.requestedPage !== CONFIG.currentPage) {
        console.warn(`数据不匹配: 请求的是 ${CONFIG.requestedPage}, 收到的是 ${CONFIG.currentPage}`);
        return;
    }
    
    CONFIG.lastLoadedPage = CONFIG.currentPage;
    
    while (container.firstChild) {
        container.removeChild(container.firstChild);
    }
    
    if (!data || !data.content) {
        if (CONFIG.DEBUG_MODE) console.log('[DEBUG] data.content 为空，显示默认内容');
        container.innerHTML = CONFIG.paperMode 
            ? '<div class="paper"><p>暂无内容，请导入数据文件</p></div>'
            : '<div class="empty-state"><p>暂无内容，请导入数据文件</p></div>';
    } else {
        if (CONFIG.DEBUG_MODE) console.log('[DEBUG] 开始解析Markdown内容');
        
        let htmlContent;
        if (data.content.includes('<') && data.content.includes('>')) {
            if (CONFIG.DEBUG_MODE) console.log('[DEBUG] 内容已是HTML格式，直接使用');
            htmlContent = data.content;
        } else {
            htmlContent = parseMarkdown(data.content);
        }
        
        if (CONFIG.DEBUG_MODE) console.log('[DEBUG] 最终HTML:', htmlContent.substring(0, 150) + '...');
        
        if (CONFIG.paperMode && !htmlContent.includes('class="paper"')) {
            htmlContent = `<div class="paper" data-page="${CONFIG.currentPage}">${htmlContent}</div>`;
        }
        
        container.innerHTML = htmlContent;
        
        if (CONFIG.paperMode) {
            container.classList.add('paper-mode');
        } else {
            container.classList.remove('paper-mode');
        }
        
        container.style.color = '';
        container.style.background = '';
        
        if (window.MathJax) {
            MathJax.typeset();
        }
        container.style.minHeight = '';
        container.style.padding = '';
        
        if (CONFIG.DEBUG_MODE) {
            console.log('[DEBUG] container.innerHTML 设置完成');
            console.log('[DEBUG] container内容长度:', container.innerHTML.length);
            console.log('[DEBUG] 实际内容预览:', container.textContent.substring(0, 100) + '...');
        }
        
        container.setAttribute('data-current-page', CONFIG.currentPage);
    }
    
    if (data.title) {
        document.title = `${data.title} - 北师珠iGEM Wiki`;
    }
    
    if (window.MathJax) {
        if (MathJax.typeset) {
            MathJax.typeset();
        } else if (MathJax.startup && MathJax.startup.promise) {
            MathJax.startup.promise.then(() => {
                MathJax.typeset();
            });
        }
    }
    
    container.style.opacity = '0';
    container.style.transition = 'opacity 0.3s ease';
    
    setTimeout(() => {
        loading.style.display = 'none';
        container.style.display = 'block';
        
        setTimeout(() => {
            container.style.opacity = '1';
        }, 10);
    }, 100);
}

function importFile(event) {
    const file = event.target.files[0];
    if (!file) return;
    
    if (file.type !== 'application/json' && !file.name.endsWith('.json')) {
        alert('请选择JSON格式的数据文件');
        return;
    }
    
    const reader = new FileReader();
    
    reader.onload = function(e) {
        try {
            const data = JSON.parse(e.target.result);
            
            if (!data.pages || typeof data.pages !== 'object') {
                throw new Error('数据格式不正确，缺少pages字段');
            }
            
            saveLocalData(data);
            
            if (CONFIG.DEBUG_MODE) {
                console.log('[DEBUG] 导入的数据:', data);
                console.log('[DEBUG] 导入的页面数量:', Object.keys(data.pages).length);
            }
            
            alert(`成功导入 ${Object.keys(data.pages).length} 个页面的数据！`);
            
            if (CONFIG.currentPage !== 'home') {
                loadWikiContent();
            }
            
        } catch (error) {
            console.error('导入数据失败:', error);
            alert('导入失败: ' + error.message);
        }
    };
    
    reader.onerror = function() {
        alert('读取文件失败');
    };
    
    reader.readAsText(file);
    
    event.target.value = '';
}

function bindEventListeners() {
    const importFileInput = document.getElementById('importFileInput');
    if (importFileInput) {
        importFileInput.addEventListener('change', importFile);
    }
    
    document.querySelectorAll('.nav-dropdown').forEach(dropdown => {
        let hideTimeout;
        
        dropdown.addEventListener('mouseenter', function() {
            clearTimeout(hideTimeout);
            const content = this.querySelector('.nav-dropdown-content');
            if (content) {
                content.style.display = 'block';
                content.style.opacity = '1';
                content.style.transform = 'translateY(0)';
            }
        });
        
        dropdown.addEventListener('mouseleave', function() {
            const content = this.querySelector('.nav-dropdown-content');
            if (content) {
                hideTimeout = setTimeout(() => {
                    content.style.opacity = '0';
                    content.style.transform = 'translateY(-10px)';
                    setTimeout(() => {
                        if (content.style.opacity === '0') {
                            content.style.display = 'none';
                        }
                    }, 200);
                }, 300);
            }
        });
    });
}

function showError(message) {
    const container = document.getElementById('wikiContent');
    const loading = document.getElementById('contentLoading');
    
    if (!container) {
        console.error('无法找到 wikiContent 元素');
        return;
    }
    
    if (loading) {
        loading.style.display = 'none';
    }
    
    container.innerHTML = `<div class="error-state" style="text-align:center; padding:2rem; color:#e74c3c;">
        <p style="font-size:1.2rem; margin-bottom:1rem;">⚠️ 加载失败</p>
        <p>${message}</p>
        <button onclick="loadWikiContent()" style="margin-top:1rem; padding:0.5rem 1.5rem; background:#3498db; color:white; border:none; border-radius:4px; cursor:pointer;">
            重试
        </button>
    </div>`;
    container.style.display = 'block';
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { initApp, initNavigation, loadWikiContent, renderWikiContent, bindEventListeners, showError, importFile, getLocalData, saveLocalData };
} else {
    document.addEventListener('DOMContentLoaded', function() {
        initApp();
    });
}
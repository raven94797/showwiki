/**
 * 社交功能模块 - 时间轴和评论系统
 */

function loadTimeline() {
    const container = document.getElementById('timelineContainer');
    if (container) {
        container.innerHTML = '<p style="text-align:center; color:#666;">暂无时间轴数据</p>';
    }
}

function renderTimeline(data) {
    const container = document.getElementById('timelineContainer');
    if (!data || !data.events || data.events.length === 0) {
        container.innerHTML = '<p style="text-align:center; color:#666;">暂无时间轴数据</p>';
        return;
    }
    
    const timelineHTML = data.events.map(event => `
        <div class="timeline-item">
            <div class="timeline-date">${event.date}</div>
            <div class="timeline-content">${event.content}</div>
        </div>
    `).join('');
    
    container.innerHTML = timelineHTML;
}

function loadComments() {
    const container = document.getElementById('commentsList');
    if (container) {
        container.innerHTML = '<p style="text-align:center; color:#666;">暂无评论</p>';
    }
}

function renderComments(data) {
    const container = document.getElementById('commentsList');
    if (!data || !data.comments || data.comments.length === 0) {
        container.innerHTML = '<p style="text-align:center; color:#666;">暂无评论</p>';
        return;
    }
    
    const commentsHTML = data.comments.map(comment => `
        <div class="comment-item">
            <div class="comment-header">
                <span class="comment-author">${comment.author}</span>
                <span class="comment-time">${formatTime(comment.timestamp)}</span>
            </div>
            <div class="comment-content">${comment.content}</div>
        </div>
    `).join('');
    
    container.innerHTML = commentsHTML;
}

function submitComment() {
    alert('仅读取版本不支持评论功能');
}

function addTimelineEvent() {
    alert('仅读取版本不支持添加时间轴事件');
}

function formatTime(timestamp) {
    const date = new Date(timestamp);
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    
    return `${year}-${month}-${day} ${hours}:${minutes}`;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { loadTimeline, renderTimeline, loadComments, renderComments, submitComment, addTimelineEvent, formatTime };
}
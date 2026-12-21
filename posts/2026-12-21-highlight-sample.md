---
title: "예제: 형광펜 표시와 코드 색칠 사용하기"
date: 2026-12-21
tags: [블로그, 마크다운]
description: 중요한 부분을 형광펜으로 칠하고, 코드에 색을 입히는 방법을 예제로 정리했습니다.
---

이 블로그에서는 ==형광펜 표시==와 ==코드 색칠==을 쓸 수 있습니다.
두 기능을 쓰는 방법을 예제로 정리했습니다.

## 형광펜 표시

강조할 부분의 앞뒤에 등호(`=`)를 두 개씩 붙이면 됩니다.

원고에 이렇게 쓰면

```
회의는 ==금요일 오후 3시==에 시작합니다.
```

블로그에서는 이렇게 보입니다.

> 회의는 ==금요일 오후 3시==에 시작합니다.

### 다른 문법과 함께 쓰기

- 굵게와 함께: ==**꼭 기억할 내용**==
- 링크와 함께: ==[마크다운 작성 가이드](2026-12-14-markdown-guide.md)==
- 코드와 함께: ==`git push`를 하면 자동으로 배포==됩니다.

긴 문장에도 쓸 수 있습니다. ==형광펜을 칠한 문장이 길어서 다음 줄로 넘어가더라도 색이 끊기지 않고 자연스럽게 이어집니다.==

표 안에서도 됩니다.

| 할 일 | 마감 |
|---|---|
| 원고 쓰기 | 12월 22일 |
| 미리보기로 확인하기 | ==12월 23일== |

### 형광펜이 되지 않는 경우

| 원고에 쓴 내용 | 이유 |
|---|---|
| `a == b` | 등호 바로 안쪽에 공백이 있으면 비교 기호로 봅니다. |
| `\==글자==` | 앞에 백슬래시를 붙이면 등호가 그대로 보입니다. |

코드 안에 쓴 등호도 바뀌지 않습니다.

==한 문단에 한두 곳만== 칠하면 중요한 부분이 더 잘 보입니다.

## 코드 색칠

코드 블록의 첫 줄에 언어 이름을 적으면 주석, 키워드, 문자열 등이 종류별로 다른 색으로 보입니다.
원고에 이렇게 쓰면

````
```js
const count = 3; // 글 개수
```
````

블로그에서는 이렇게 보입니다.

```js
const count = 3; // 글 개수
```

### 언어별 예제

JavaScript (`js`)

```js
// 최신 글부터 정렬하기
function sortPosts(posts) {
  return posts.sort((a, b) => b.date - a.date);
}
console.log(`글 ${posts.length}개`);
```

HTML (`html`)

```html
<!-- 홈으로 가는 링크 -->
<a class="site-title" href="index.html">내 블로그</a>
```

CSS (`css`)

```css
/* 형광펜 색 */
.post-content mark {
  padding: 0.1em 0.2em;
  background: #fff0a3;
}
```

JSON (`json`)

```json
{
  "title": "내 블로그",
  "wordsPerMinute": 500
}
```

PowerShell (`powershell`)

```powershell
# 원고 파일의 개수 세기
$files = Get-ChildItem -Path "posts" -Filter "*.md"
Write-Host "글 $($files.Count)개"
```

Bash (`bash`)

```bash
# 새 글 올리기
git add posts/
git commit -m "새 글: 제목"
git push
```

Python (`python`)

```python
# 인사말 출력하기
def greet(name):
    return f"안녕하세요, {name}님"

print(greet("방문자"))
```

언어 이름을 적지 않으면 ==한 가지 색==으로 나옵니다.

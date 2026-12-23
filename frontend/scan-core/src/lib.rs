//! 문서 훑기: 읽는 데 걸리는 시간, 차례, 중요해 보이는 문장, 자주 나오는 말,
//! 할 일·날짜·금액을 뽑는다. 글을 어디로도 보내지 않고, 모델도 쓰지 않는다.

mod dates;
mod json;
mod text;

use std::collections::HashMap;

pub use json::to_json;

/// 훑은 결과. 문장은 모두 원문에서 그대로 가져온다(지어내지 않는다).
#[derive(Debug, Default)]
pub struct Report {
    pub words: usize,
    pub sentences: usize,
    pub minutes: usize,
    pub level: &'static str,
    pub outline: Vec<String>,
    pub summary: Vec<String>,
    pub keywords: Vec<(String, usize)>,
    pub todos: Vec<String>,
    pub dates: Vec<String>,
    pub money: Vec<String>,
}

const SUMMARY: usize = 5;
const KEYWORDS: usize = 15;
const LIST: usize = 12;
/// 한 문장이 이보다 길면 잘라서 보여 준다(줄바꿈 없는 긴 글 대비).
const MAX_SENTENCE: usize = 400;

/// 요구하는 말투. 이것이 있으면 할 일이다.
const MUST: [&str; 22] = [
    "해야", "하여야", "야 합니", "야 한다", "야 해요", "야 됩니", "야 된다", "바랍니다", "주세요", "주십시오",
    "주시기", "십시오", "하세요", "필수", "반드시", "must ", "should ", "deadline", "due ", "required",
    "please ", "need to ",
];
/// "신청"·"제출"만 있는 문장은 안내일 뿐이라, 마감을 말할 때만 할 일로 센다.
const DEADLINE: [&str; 4] = ["까지", "마감", "기한", "기간"];
const ACTION: [&str; 7] = ["신청", "제출", "납부", "접수", "등록", "회신", "응시"];

fn is_todo(sentence: &str) -> bool {
    // 인사말과 "due to"(때문에)는 요구가 아니다.
    let lower = sentence.to_lowercase().replace("안녕하세요", "").replace("due to ", "");
    let has = |marks: &[&str]| marks.iter().any(|m| lower.contains(m));
    has(&MUST) || (has(&DEADLINE) && has(&ACTION))
}

pub fn scan(input: &str) -> Report {
    // 제목 줄은 차례에만 쓰고 문장 고르기에서는 뺀다.
    let body: String = input
        .lines()
        .filter(|line| text::heading(line).is_none())
        .collect::<Vec<_>>()
        .join("\n");
    let sentences = text::sentences(&text::unwrap(&body));
    let tokens: Vec<Vec<String>> = sentences.iter().map(|s| text::words(s)).collect();
    let mut counts: HashMap<&str, usize> = HashMap::new();
    for word in tokens.iter().flatten() {
        if text::is_keyword(word) {
            *counts.entry(word.as_str()).or_default() += 1;
        }
    }

    let words = input.split_whitespace().count();
    let hangul = input.chars().filter(|c| text::is_hangul(*c)).count();
    let latin_words = input
        .split_whitespace()
        .filter(|w| w.chars().any(|c| c.is_ascii_alphabetic()))
        .count();
    // 한글은 분당 500자, 영어는 분당 200낱말쯤.
    let minutes = if words == 0 {
        0
    } else {
        (hangul as f64 / 500.0 + latin_words as f64 / 200.0).ceil().max(1.0) as usize
    };

    let mut keywords: Vec<(String, usize)> = counts
        .iter()
        .filter(|(_, n)| **n > 1)
        .map(|(w, n)| (w.to_string(), *n))
        .collect();
    keywords.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    keywords.truncate(KEYWORDS);

    Report {
        words,
        sentences: sentences.len(),
        minutes,
        level: level(&tokens),
        outline: unique(input.lines().filter_map(text::heading), 40),
        summary: summarize(&sentences, &tokens, &counts),
        keywords,
        todos: unique(
            sentences.iter().filter(|s| is_todo(s)).map(|s| clip(s)),
            LIST,
        ),
        dates: unique(dates::dates(input).into_iter(), LIST),
        money: unique(dates::money(input).into_iter(), LIST),
    }
}

/// 자주 나오는 말이 많이 든 문장을 고르고, 원래 순서로 돌려준다.
fn summarize(sentences: &[String], tokens: &[Vec<String>], counts: &HashMap<&str, usize>) -> Vec<String> {
    let mut scored: Vec<(f64, usize)> = tokens
        .iter()
        .enumerate()
        .filter(|(_, t)| (5..=60).contains(&t.len()))
        .map(|(i, t)| {
            let sum: usize = t.iter().filter_map(|w| counts.get(w.as_str())).sum();
            // 긴 문장이 무조건 이기지 않게 길이의 제곱근으로 나눈다.
            (sum as f64 / (t.len() as f64).sqrt(), i)
        })
        .collect();
    scored.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
    let mut picked: Vec<usize> = scored.iter().take(SUMMARY).map(|(_, i)| *i).collect();
    picked.sort_unstable();
    unique(picked.into_iter().map(|i| clip(&sentences[i])), SUMMARY)
}

/// 문장 길이와 긴 영어 낱말의 비율로 어림한 난이도.
fn level(tokens: &[Vec<String>]) -> &'static str {
    let total: usize = tokens.iter().map(Vec::len).sum();
    if total == 0 {
        return "";
    }
    let average = total as f64 / tokens.len() as f64;
    let long = tokens.iter().flatten().filter(|w| w.is_ascii() && w.len() >= 9).count();
    let ratio = long as f64 / total as f64;
    if average > 24.0 || ratio > 0.22 {
        "어려움"
    } else if average > 13.0 || ratio > 0.1 {
        "보통"
    } else {
        "쉬움"
    }
}

fn clip(sentence: &str) -> String {
    match sentence.char_indices().nth(MAX_SENTENCE) {
        Some((end, _)) => format!("{}…", &sentence[..end]),
        None => sentence.to_string(),
    }
}

fn unique(items: impl Iterator<Item = String>, limit: usize) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    items.filter(|s| seen.insert(s.clone())).take(limit).collect()
}

// ---- 브라우저에서 부르는 입구. 글을 메모리에 쓰고, 결과 JSON의 위치와 길이를 받는다. ----

#[no_mangle]
pub extern "C" fn hp_alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// # Safety
/// `ptr`와 `len`은 `hp_alloc`이나 `hp_scan`이 돌려준 것이어야 하고, 한 번만 부른다.
#[no_mangle]
pub unsafe extern "C" fn hp_free(ptr: *mut u8, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
}

/// # Safety
/// `ptr`부터 `len` 바이트는 `hp_alloc`으로 받은 곳이어야 한다.
#[no_mangle]
pub unsafe extern "C" fn hp_scan(ptr: *const u8, len: usize) -> u64 {
    let input = String::from_utf8_lossy(std::slice::from_raw_parts(ptr, len));
    let out = to_json(&scan(&input)).into_bytes().into_boxed_slice();
    let size = out.len() as u64;
    let at = Box::into_raw(out) as *mut u8 as usize as u64;
    (at << 32) | size
}

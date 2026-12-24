//! 문장·낱말 나누기와 차례 줄 알아보기.

pub fn is_hangul(c: char) -> bool {
    ('가'..='힣').contains(&c)
}

/// 화면 폭 때문에 접힌 줄을 잇는다. PDF에서 꺼낸 글은 문장 가운데서 줄이 바뀐다.
pub fn unwrap(input: &str) -> String {
    let mut out = String::new();
    // 이은 결과가 아니라 원래의 바로 앞 줄을 본다(짧은 줄 뒤는 잇지 않고, 매번 다시 세지 않는다).
    let mut previous = "";
    for line in input.lines() {
        let line = line.trim();
        let wrapped = previous.chars().count() >= WRAP
            && !previous.ends_with(['.', '!', '?', '。', ':'])
            && !line.is_empty()
            && !line.starts_with(['#', '-', '*', '•'])
            && heading(line).is_none();
        if wrapped {
            out.push(' ');
        } else if !out.is_empty() {
            out.push('\n');
        }
        out.push_str(line);
        previous = line;
    }
    out
}

/// 이보다 짧은 줄은 목록·표처럼 일부러 끊은 것으로 본다.
const WRAP: usize = 40;

/// 줄바꿈이나 마침표(뒤가 빈칸)에서 끊는다. 3.14 같은 숫자는 끊지 않는다.
pub fn sentences(input: &str) -> Vec<String> {
    let mut out = Vec::new();
    for line in input.lines() {
        let mut current = String::new();
        let mut chars = line.chars().peekable();
        while let Some(c) = chars.next() {
            current.push(c);
            let ends = matches!(c, '.' | '!' | '?' | '。')
                && chars.peek().map_or(true, |n| n.is_whitespace());
            if ends {
                push(&mut out, &mut current);
            }
        }
        push(&mut out, &mut current);
    }
    out
}

fn push(out: &mut Vec<String>, current: &mut String) {
    let trimmed = current.trim().trim_start_matches(['#', '-', '*', '•', ' ']);
    if trimmed.chars().any(char::is_alphanumeric) {
        out.push(trimmed.to_string());
    }
    current.clear();
}

/// 조사·어미를 대강 떼어 같은 낱말끼리 모이게 한다(형태소 분석은 하지 않는다).
const ENDINGS: [&str; 26] = [
    "에서는", "으로는", "에게서", "합니다", "입니다", "해야", "하는", "한다", "하고", "에서", "에게",
    "으로", "부터", "까지", "은", "는", "이", "가", "을", "를", "의", "에", "로", "와", "과", "도",
];

pub fn words(sentence: &str) -> Vec<String> {
    sentence
        .split(|c: char| !c.is_alphanumeric() && c != '\'')
        .filter(|w| !w.is_empty())
        .map(|w| {
            let word = w.trim_matches('\'').to_lowercase();
            let word = word.strip_suffix("'s").unwrap_or(&word).to_string();
            if word.chars().all(is_hangul) {
                for end in ENDINGS {
                    if let Some(stem) = word.strip_suffix(end) {
                        if stem.chars().count() >= 2 {
                            return stem.to_string();
                        }
                    }
                }
            }
            word
        })
        .filter(|w| !w.is_empty())
        .collect()
}

const STOP: &str = " the a an and or of to in on for with is are was were be been this that these those it its as by at from we our you your they their not can will may has have had which who what when where how than then also such into about over more most other some any each all there here but if so no do does done using used use et al 그리고 그러나 또는 또한 있는 있다 없는 없다 위해 대한 대해 통해 따라 경우 때문 이러한 그런 이런 것은 것이 것을 합니 있습 수도 우리 다음 모든 각각 합니다 됩니다 입니다 있습니다 없습니다 합니 드립니다 바랍니다 해야 ";

pub fn is_keyword(word: &str) -> bool {
    word.chars().count() >= 2
        && !word.chars().all(|c| c.is_ascii_digit())
        && !STOP.contains(&format!(" {word} "))
}

/// 표의 자료 줄처럼 숫자 칸이 셋 이상인가. 대문자·번호로 시작해도 제목이 아니다.
fn data_row(line: &str) -> bool {
    line.split_whitespace()
        .filter(|token| {
            let digits = token.trim_end_matches(['%', 'K', 'M', 'B', 'k']);
            digits.chars().any(|c| c.is_ascii_digit())
                && digits.chars().all(|c| c.is_ascii_digit() || ".,±+-~".contains(c))
        })
        .count()
        >= 3
}

/// 제목처럼 보이는 줄. `# 제목`, `1.2 Method`, `제3조`, `Ⅱ. 개요`, 대문자 줄.
pub fn heading(line: &str) -> Option<String> {
    let line = line.trim();
    let length = line.chars().count();
    if length < 2 || length > 70 {
        return None;
    }
    let marked = line.starts_with('#');
    let body = line.trim_start_matches('#').trim();
    if marked {
        return (!body.is_empty()).then(|| body.to_string());
    }
    if body.ends_with(['.', ',', '다', ':', ';']) || data_row(body) {
        return None;
    }
    let mut parts = body.splitn(2, ' ');
    let first = parts.next().unwrap_or("");
    // 번호 뒤에는 글이 있어야 하고("0.39 0.46"은 표의 조각), 대문자 줄에는 낱말다운 낱말이 있어야 한다("S A U").
    let numbered = parts.next().is_some_and(|rest| rest.chars().any(char::is_alphabetic))
        && first.chars().next().is_some_and(|c| c.is_ascii_digit())
        && first.chars().all(|c| c.is_ascii_digit() || c == '.')
        && first.len() <= 6;
    // 부록 번호: A.1, D.3
    let appendix = first.len() <= 6
        && first.split_once('.').is_some_and(|(letter, number)| {
            letter.len() == 1
                && letter.chars().all(|c| c.is_ascii_uppercase())
                && number.starts_with(|c: char| c.is_ascii_digit())
        });
    let article = body.starts_with('제')
        && body.chars().nth(1).is_some_and(|c| c.is_ascii_digit())
        && (first.contains('조') || first.contains('장') || first.contains('절'));
    let roman = first.ends_with('.') && first.chars().next().is_some_and(|c| "ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ".contains(c));
    let caps = body.split(|c: char| !c.is_ascii_alphabetic()).any(|word| word.len() >= 4)
        && !body.chars().any(|c| c.is_ascii_lowercase() || is_hangul(c));
    (numbered || appendix || article || roman || caps).then(|| body.to_string())
}

//! 날짜와 금액 찾기. 정규식 라이브러리 없이 글자를 차례로 본다.

/// `from`에서 시작하는 숫자(쉼표 허용)의 끝.
fn number(chars: &[char], from: usize, commas: bool) -> usize {
    let mut i = from;
    while i < chars.len()
        && (chars[i].is_ascii_digit()
            || (commas && chars[i] == ',' && chars.get(i + 1).is_some_and(char::is_ascii_digit)))
    {
        i += 1;
    }
    i
}

fn starts_number(chars: &[char], i: usize) -> bool {
    chars[i].is_ascii_digit() && (i == 0 || !chars[i - 1].is_ascii_digit())
}

fn skip_space(chars: &[char], i: usize) -> usize {
    if chars.get(i) == Some(&' ') {
        i + 1
    } else {
        i
    }
}

/// `2026-12-31`, `2026. 12. 31`, `2026년 3월 5일`, `12월 31일`, `December 31, 2026`.
pub fn dates(input: &str) -> Vec<String> {
    let chars: Vec<char> = input.chars().collect();
    let mut out = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        match date_at(&chars, i).or_else(|| english_date_at(&chars, i)) {
            Some(end) => {
                out.push(chars[i..end].iter().collect());
                i = end;
            }
            None => i += 1,
        }
    }
    out
}

fn date_at(chars: &[char], start: usize) -> Option<usize> {
    if !starts_number(chars, start) {
        return None;
    }
    let first = number(chars, start, false);
    let width = first - start;
    // 2026-12-31
    if width == 4 {
        if let Some(&sep @ ('-' | '.' | '/')) = chars.get(first) {
            let m = skip_space(chars, first + 1);
            let m_end = number(chars, m, false);
            if (1..=2).contains(&(m_end - m)) && chars.get(m_end) == Some(&sep) {
                let d = skip_space(chars, m_end + 1);
                let d_end = number(chars, d, false);
                if (1..=2).contains(&(d_end - d)) {
                    return Some(d_end);
                }
            }
        }
    }
    // (2026년) 12월 31일
    let month = if width == 4 && chars.get(first) == Some(&'년') {
        skip_space(chars, first + 1)
    } else {
        start
    };
    let m_end = number(chars, month, false);
    if !(1..=2).contains(&(m_end - month)) || chars.get(m_end) != Some(&'월') {
        return None;
    }
    let day = skip_space(chars, m_end + 1);
    let d_end = number(chars, day, false);
    ((1..=2).contains(&(d_end - day)) && chars.get(d_end) == Some(&'일')).then(|| d_end + 1)
}

const MONTHS: [&str; 12] = [
    "January", "February", "March", "April", "May", "June", "July", "August", "September",
    "October", "November", "December",
];

fn english_date_at(chars: &[char], start: usize) -> Option<usize> {
    let name = MONTHS.iter().find(|m| {
        m.chars().enumerate().all(|(k, c)| chars.get(start + k) == Some(&c))
    })?;
    let day = skip_space(chars, start + name.len());
    let d_end = number(chars, day, false);
    if day == start + name.len() || !(1..=2).contains(&(d_end - day)) {
        return None;
    }
    if chars.get(d_end) == Some(&',') {
        let year = skip_space(chars, d_end + 1);
        let y_end = number(chars, year, false);
        if y_end - year == 4 {
            return Some(y_end);
        }
    }
    Some(d_end)
}

/// `1,200원`, `30만 원`, `2억원`, `$1,000`, `₩5000`, `15 달러`.
pub fn money(input: &str) -> Vec<String> {
    let chars: Vec<char> = input.chars().collect();
    let mut out = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let mut end = None;
        // 단위가 없는 숫자 뭉치는 통째로 건너뛴다. 쉼표로 이은 긴 목록을 되풀이해 훑지 않는다.
        let mut next = i + 1;
        if matches!(chars[i], '$' | '₩' | '€' | '¥') && chars.get(i + 1).is_some_and(char::is_ascii_digit) {
            let mut e = number(&chars, i + 1, true);
            if chars.get(e) == Some(&'.') && chars.get(e + 1).is_some_and(char::is_ascii_digit) {
                e = number(&chars, e + 1, false);
            }
            end = Some(e);
        } else if starts_number(&chars, i) {
            let mut e = number(&chars, i, true);
            next = e;
            while matches!(chars.get(e), Some('천' | '만' | '억' | '조')) {
                e += 1;
            }
            let unit = skip_space(&chars, e);
            if chars.get(unit) == Some(&'원') {
                end = Some(unit + 1);
            } else if chars.get(unit) == Some(&'달') && chars.get(unit + 1) == Some(&'러') {
                end = Some(unit + 2);
            }
        }
        match end {
            Some(end) => {
                out.push(chars[i..end].iter().collect());
                i = end;
            }
            None => i = next,
        }
    }
    out
}

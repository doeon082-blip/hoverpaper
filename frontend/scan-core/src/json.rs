//! 결과를 JSON 글로. 의존성을 늘리지 않으려고 직접 쓴다.

use std::fmt::Write;

use crate::Report;

fn quote(out: &mut String, text: &str) {
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

fn list(out: &mut String, name: &str, items: &[String]) {
    let _ = write!(out, ",\"{name}\":[");
    for (i, item) in items.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        quote(out, item);
    }
    out.push(']');
}

pub fn to_json(report: &Report) -> String {
    let mut out = String::new();
    let _ = write!(
        out,
        "{{\"words\":{},\"sentences\":{},\"minutes\":{},\"level\":\"{}\"",
        report.words, report.sentences, report.minutes, report.level
    );
    list(&mut out, "outline", &report.outline);
    list(&mut out, "summary", &report.summary);
    list(&mut out, "todos", &report.todos);
    list(&mut out, "dates", &report.dates);
    list(&mut out, "money", &report.money);
    out.push_str(",\"keywords\":[");
    for (i, (word, count)) in report.keywords.iter().enumerate() {
        if i > 0 {
            out.push(',');
        }
        out.push_str("{\"word\":");
        quote(&mut out, word);
        let _ = write!(out, ",\"count\":{count}}}");
    }
    out.push_str("]}");
    out
}

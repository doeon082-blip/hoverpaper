use scan_core::{scan, to_json};

const NOTICE: &str = "1 장학금 안내\n장학금 신청 서류는 2026년 3월 5일까지 제출해야 합니다.\n지원 금액은 1,200,000원이고 장학금 선발은 December 31, 2026에 끝납니다.\n장학금 신청 방법은 학과 사무실에 문의하면 됩니다. 버전 3.14 는 그대로.\n";

#[test]
fn 서류에서_할일_날짜_금액_차례를_뽑는다() {
    let r = scan(NOTICE);
    assert_eq!(r.outline, ["1 장학금 안내"]);
    assert_eq!(r.dates, ["2026년 3월 5일", "December 31, 2026"]);
    assert_eq!(r.money, ["1,200,000원"]);
    assert!(r.todos.iter().any(|s| s.contains("제출해야")));
    assert_eq!(r.keywords[0].0, "장학금");
    assert!(!r.summary.iter().chain(&r.todos).any(|s| s == "1 장학금 안내"), "제목은 문장이 아니다");
    assert!(r.minutes >= 1);
    assert!(r.summary.iter().all(|s| NOTICE.contains(s.as_str())), "원문에 없는 문장을 만들지 않는다");
    assert!(!r.summary.iter().any(|s| s == "버전 3."), "숫자 가운데서 끊지 않는다");
}

#[test]
fn 빈_글과_이상한_글에도_멈추지_않는다() {
    assert_eq!(scan("").minutes, 0);
    let pieces = ["", " ", "\n", ".", "1", "2026", "-", "년", "월", "일", "원", "$", "만", ",", "\"", "\\", "\u{0}", "😀", "가", "a", "#", "December ", "제1조"];
    // 정해진 순서의 가짜 난수로 조각을 섞는다(같은 입력이 다시 나온다).
    let mut seed: u64 = 7;
    for _ in 0..3000 {
        let mut text = String::new();
        for _ in 0..40 {
            seed = seed.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1);
            text.push_str(pieces[(seed >> 33) as usize % pieces.len()]);
        }
        let out = to_json(&scan(&text));
        assert!(out.starts_with('{') && out.ends_with('}'), "{text:?}");
        assert!(!out.chars().any(|c| (c as u32) < 0x20), "{text:?}");
    }
    let long = "word ".repeat(200_000);
    assert!(scan(&long).summary.iter().all(|s| s.chars().count() <= 401));
}

#[test]
fn 접힌_줄은_잇고_짧은_줄은_둔다() {
    let pdf = "The committee will review every application that arrives before the\nannounced deadline and must reply in writing.\n성적 증명서\n소득 증명서\n";
    let r = scan(pdf);
    assert_eq!(r.sentences, 3);
    assert!(r.todos[0].ends_with("in writing.") && r.todos[0].starts_with("The committee"));
}

#[test]
fn 접힌_줄을_이은_뒤의_짧은_줄은_따로_둔다() {
    let text = "지원 자격은 다음과 같고 아래 서류를 빠짐없이 모두 갖추어 제출한 사람으로서 그리고\n서류\n성적표\n";
    assert_eq!(scan(text).sentences, 2);
}

#[test]
fn 큰_숫자_목록과_부호_없는_긴_글에도_멈추지_않는다() {
    let started = std::time::Instant::now();
    assert!(scan(&"1,".repeat(100_000)).money.is_empty());
    let rows = "alpha beta gamma delta epsilon zeta eta theta iota kappa\n".repeat(10_000);
    assert_eq!(scan(&rows).sentences, 1);
    assert_eq!(scan("총 1,200,000원").money, ["1,200,000원"]);
    assert!(started.elapsed().as_secs() < 10, "{:?}", started.elapsed());
}

#[test]
fn 안내만_하는_문장은_할일로_세지_않는다() {
    let text = "2027년 국가장학금 신청 안내\n재학생은 신청할 수 있습니다.\n안녕하세요.\nDue to rain, the event moved.\n분야 해석은 다음과 같습니다.\n신청 기간은 2월 26일까지입니다.\n서류를 내야 합니다.\n방문해 주세요.\n납부 기한: 3월 10일\n";
    assert_eq!(
        scan(text).todos,
        ["신청 기간은 2월 26일까지입니다.", "서류를 내야 합니다.", "방문해 주세요.", "납부 기한: 3월 10일"]
    );
}

#[test]
fn 표의_숫자_줄은_차례가_아니고_et_al은_자주_나오는_말이_아니다() {
    let text = "5 RESULTS\nGPT-2 M (FT) 354.92M 68.2 8.62 2.47\n1 1.23 68.72 8.7215 0.4565\n0.39 0.46\nS A U MET↑ S A U S A\nD.1 RoBERTa\nHu et al. show it. Li et al. agree. Wu et al. too.\n";
    let r = scan(text);
    assert_eq!(r.outline, ["5 RESULTS", "D.1 RoBERTa"]);
    assert!(r.keywords.iter().all(|(word, _)| word != "et" && word != "al"));
}

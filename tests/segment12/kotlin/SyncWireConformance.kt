// Standalone JVM fixture harness only. No Android SDK, network, or app storage.
import java.io.File
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.Base64

private const val LIMIT = 16384
private const val SAFE = 9007199254740991L
private fun decode(bytes: ByteArray): String {
    require(bytes.size <= LIMIT)
    val result = StandardCharsets.UTF_8.newDecoder()
        .onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT)
        .decode(ByteBuffer.wrap(bytes)).toString()
    require(!result.startsWith('\uFEFF'))
    return result
}
private class StrictParser(private val text: String) {
    private var i = 0
    private fun ws() { while (i < text.length && text[i] in " \t\r\n") i++ }
    private fun peek() = text.getOrNull(i)
    private fun take(c: Char) { require(peek() == c); i++ }
    private fun string(): String {
        take('"')
        val b = StringBuilder()
        while (true) {
            val c = peek() ?: error("unterminated string")
            i++
            when (c) {
                '"' -> break
                '\\' -> {
                    val e = peek() ?: error("escape"); i++
                    b.append(when (e) {
                        '"', '\\', '/' -> e
                        'b' -> '\b'; 'f' -> '\u000c'; 'n' -> '\n'; 'r' -> '\r'; 't' -> '\t'
                        'u' -> {
                            require(i + 4 <= text.length)
                            val hex = text.substring(i, i + 4)
                            require(hex.all { it in '0'..'9' || it in 'a'..'f' || it in 'A'..'F' })
                            i += 4
                            hex.toInt(16).toChar()
                        }
                        else -> error("invalid escape")
                    })
                }
                else -> { require(c >= ' '); b.append(c) }
            }
        }
        val s = b.toString()
        var j = 0
        while (j < s.length) {
            val c = s[j++]
            if (c.isHighSurrogate()) {
                require(j < s.length && s[j].isLowSurrogate()); j++
            } else require(!c.isLowSurrogate())
        }
        return s
    }
    private fun value(depth: Int): Any? {
        require(depth <= 12); ws()
        return when (peek()) {
            '"' -> string()
            '{' -> {
                i++; ws(); val m = sortedMapOf<String, Any?>()
                if (peek() == '}') { i++; return m }
                while (true) {
                    ws(); val k = string()
                    require(!m.containsKey(k) && k !in setOf("__proto__", "constructor", "prototype"))
                    ws(); take(':'); m[k] = value(depth + 1); ws()
                    if (peek() == '}') { i++; break }
                    take(',')
                }
                m
            }
            '[' -> {
                i++; ws(); val a = mutableListOf<Any?>()
                if (peek() == ']') { i++; return a }
                while (true) {
                    a.add(value(depth + 1)); ws()
                    if (peek() == ']') { i++; break }
                    take(',')
                }
                a
            }
            't' -> { literal("true"); true }
            'f' -> { literal("false"); false }
            'n' -> { literal("null"); null }
            else -> {
                val start = i
                if (peek() == '-') i++
                if (peek() == '0') i++ else {
                    require(peek()?.let { it in '1'..'9' } == true)
                    while (peek()?.let { it in '0'..'9' } == true) i++
                }
                val token = text.substring(start, i)
                require(token != "-0")
                val n = token.toLong()
                require(n in -SAFE..SAFE)
                n
            }
        }
    }
    private fun literal(s: String) { require(text.startsWith(s, i)); i += s.length }
    fun parse(): Any? { val result = value(0); ws(); require(i == text.length); return result }
}
private fun parse(bytes: ByteArray): Any? = StrictParser(decode(bytes)).parse()
private fun quote(s: String): String = buildString {
    append('"')
    for (c in s) when (c) {
        '"' -> append("\\\""); '\\' -> append("\\\\"); '\b' -> append("\\b")
        '\u000c' -> append("\\f"); '\n' -> append("\\n"); '\r' -> append("\\r"); '\t' -> append("\\t")
        else -> if (c < ' ') { append("\\u"); append(c.code.toString(16).padStart(4, '0')) } else append(c)
    }
    append('"')
}
private fun canonical(v: Any?): String = when (v) {
    null -> "null"
    is String -> quote(v)
    is Long, is Boolean -> v.toString()
    is List<*> -> v.joinToString(",", "[", "]") { canonical(it) }
    is Map<*, *> -> v.entries.sortedBy { it.key as String }.joinToString(",", "{", "}") {
        quote(it.key as String) + ":" + canonical(it.value)
    }
    else -> error("unsupported")
}
private fun fingerprint(s: String) = MessageDigest.getInstance("SHA-256")
    .digest(s.toByteArray(StandardCharsets.UTF_8)).joinToString("") { (it.toInt() and 255).toString(16).padStart(2, '0') }

private fun verifyAck(account: String, op: Map<*, *>, digest: String, ack: Any?): Boolean {
    if (ack !is Map<*, *>) return false
    return ack.keys == setOf("protocolVersion","accountId","operationId","entityKind","entityId","fingerprint","resultingVersion","status") &&
        ack["protocolVersion"] == 1L && ack["accountId"] == account && ack["operationId"] == op["operationId"] &&
        ack["entityKind"] == op["entityKind"] && ack["entityId"] == op["entityId"] &&
        ack["fingerprint"] == digest && ack["resultingVersion"] == (op["expectedVersion"] as Long) + 1 &&
        ack["status"] == "committed"
}
private fun outcome(status: Int): String = when (status) {
    401 -> "reauthenticate"; 403 -> "denied"; 400, 422 -> "invalid"
    408, 429, in 500..599 -> "retry-same-operation"
    else -> "review"
}
private fun b64(s: String) = Base64.getDecoder().decode(s)
fun main(args: Array<String>) {
    var passed = 0
    File(args.single()).forEachLine(StandardCharsets.UTF_8) { line ->
        val fields = line.split('\t')
        when (fields[0]) {
            "vector" -> {
                val op = parse(b64(fields[1])) as Map<*, *>
                val c = canonical(op)
                check(c == decode(b64(fields[2])))
                check(fingerprint(c) == fields[3])
                val account = decode(b64(fields[4]))
                val ack = parse(b64(fields[5]))
                check(verifyAck(account, op, fields[3], ack))
                check(!verifyAck("other-fixture-account", op, fields[3], ack))
                val bad = (ack as Map<*, *>).entries.associate { it.key as String to it.value }.toMutableMap()
                bad["resultingVersion"] = "4"
                check(!verifyAck(account, op, fields[3], bad))
            }
            "invalid" -> check(runCatching { parse(b64(fields[1])) }.isFailure)
            "retry" -> check(outcome(fields[1].toInt()) == fields[2])
            else -> error("unknown fixture")
        }
        passed++
    }
    println("Kotlin wire fixture cases passed: " + passed)
}

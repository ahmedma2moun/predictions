package com.maamoun.footballpredictions.features.matchdetail

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.maamoun.footballpredictions.core.designsystem.Card
import com.maamoun.footballpredictions.core.designsystem.SectionTitle
import com.maamoun.footballpredictions.core.designsystem.Tokens
import com.maamoun.footballpredictions.core.designsystem.W
import com.maamoun.footballpredictions.core.designsystem.appFont
import com.maamoun.footballpredictions.core.designsystem.palette
import com.maamoun.footballpredictions.core.networking.dto.ChannelGroup

/** English display names for the countries the server returns channels for (same table as web and iOS). */
val channelCountryNames: Map<String, String> = mapOf(
    "AL" to "Albania", "PL" to "Poland", "EG" to "Egypt", "SA" to "Saudi Arabia", "HR" to "Croatia",
    "IL" to "Israel", "RS" to "Serbia", "BA" to "Bosnia and Herzegovina",
)

/** Regional-indicator flag emoji for an ISO alpha-2 code. */
fun countryFlag(code: String): String =
    code.uppercase().map { String(Character.toChars(0x1F1E6 + (it.code - 'A'.code))) }.joinToString("")

/** "Where to watch" card. Not shown when no channels are known — that does not mean the match is not televised. */
@Composable
fun WhereToWatchCard(channels: List<ChannelGroup>) {
    if (channels.isEmpty()) return
    val c = palette
    Card(spacing = Tokens.Spacing.sm) {
        SectionTitle("Where to watch")
        channels.forEach { group ->
            val country = channelCountryNames[group.countryCode] ?: group.countryCode
            Row(
                Modifier.fillMaxWidth().padding(vertical = Tokens.Spacing.xs)
                    .semantics(mergeDescendants = true) { contentDescription = "$country: ${group.names.joinToString(", ")}" },
                horizontalArrangement = Arrangement.spacedBy(Tokens.Spacing.md),
            ) {
                Row(Modifier.width(128.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(countryFlag(group.countryCode), modifier = Modifier.clearAndSetSemantics { })
                    Text(country, color = c.foreground, maxLines = 1, overflow = TextOverflow.Ellipsis, style = appFont(Tokens.FontSize.sm, W.Semibold))
                }
                Text(group.names.joinToString(" · "), color = c.mutedForeground, style = appFont(Tokens.FontSize.sm), modifier = Modifier.weight(1f))
            }
        }
    }
}

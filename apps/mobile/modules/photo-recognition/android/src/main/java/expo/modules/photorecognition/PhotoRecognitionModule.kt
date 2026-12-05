package expo.modules.photorecognition

import android.net.Uri
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.label.ImageLabeling
import com.google.mlkit.vision.label.defaults.ImageLabelerOptions
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Photo illisible (fichier absent, format inconnu). */
internal class ImageUnreadableException(cause: Throwable) :
  CodedException("Photo illisible", cause)

/** Échec de la reconnaissance par ML Kit. */
internal class RecognitionFailedException(cause: Throwable) :
  CodedException("Reconnaissance impossible", cause)

/**
 * Reconnaissance des photos sur le téléphone (lot 30, ADR 0039), Android : ML Kit, modèles
 * embarqués dans l'application (aucun appel réseau, fonctionne hors ligne). La photo est lue
 * depuis son fichier local, jamais envoyée ni conservée par le module.
 *
 * Les fonctions asynchrones de l'API Expo Modules tournent hors du fil principal : attendre la
 * tâche ML Kit avec `Tasks.await` y est permis.
 */
class PhotoRecognitionModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PhotoRecognition")

    /** Étiquettes de l'image (anglais), confiance entre 0 et 1, au-dessus de 0,3. */
    AsyncFunction("labelImage") { uri: String ->
      val image = inputImage(uri)
      val labeler = ImageLabeling.getClient(
        ImageLabelerOptions.Builder().setConfidenceThreshold(MIN_CONFIDENCE).build()
      )
      try {
        val labels = Tasks.await(labeler.process(image))
        labels.take(MAX_LABELS).map {
          mapOf("label" to it.text, "confidence" to it.confidence.toDouble())
        }
      } catch (e: Exception) {
        throw RecognitionFailedException(e)
      } finally {
        labeler.close()
      }
    }

    /** Texte de l'image (alphabet latin), ligne par ligne, dans l'ordre de lecture de ML Kit. */
    AsyncFunction("recognizeText") { uri: String ->
      val image = inputImage(uri)
      val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
      try {
        val text = Tasks.await(recognizer.process(image))
        val lines = text.textBlocks.flatMap { block -> block.lines.map { it.text } }
        mapOf("text" to lines.joinToString("\n"), "lines" to lines)
      } catch (e: Exception) {
        throw RecognitionFailedException(e)
      } finally {
        recognizer.close()
      }
    }
  }

  private fun inputImage(uri: String): InputImage {
    val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
    return try {
      InputImage.fromFilePath(context, Uri.parse(uri))
    } catch (e: Exception) {
      throw ImageUnreadableException(e)
    }
  }

  private companion object {
    const val MIN_CONFIDENCE = 0.3f
    const val MAX_LABELS = 25
  }
}
